import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'

import { auth, db, storage } from './admin.js'
import { EMAIL_PATTERN } from './create-user.js'
import { escapeHtml } from './email-template.js'
import { getTargetUserDocs } from './on-announcement-created.js'
import { requireAdmin } from './require-admin.js'
import { NO_REPLY_EMAIL, resendApiKey, sendEmail } from './send-email.js'
import { withSentry } from './sentry.js'

const enforceAppCheck = process.env.FUNCTIONS_EMULATOR !== 'true'

// Resend allows 50 recipients (to + cc + bcc) per email.
const MAX_RECIPIENTS = 50
// Gmail's own attachment limit (Resend allows 40MB).
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024
const ATTACHMENT_PREFIX = 'group-email-attachments/'

interface SendGroupEmailInput {
  /** Same audiences as announcements. */
  audience: 'all' | 'marathon' | 'marathon_confirmed' | 'users'
  targetMarathonId?: string
  targetUserIds?: string[]
  cc?: string[]
  subject: string
  /** Formatted message from the admin's editor (bold, italic, lists, links). */
  html: string
  /** Storage paths under group-email-attachments/, uploaded by the admin client. */
  attachmentPaths?: string[]
}

// shortcut: regex strip, not a full allowlist sanitizer; fine while only admins can call this, swap for one if non-admins ever can.
function stripUnsafeHtml(html: string): string {
  return html
    .replace(/<(script|style|iframe|object|embed|form)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed|form|input|button|meta|link)\b[^>]*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["']?)\s*javascript:/gi, '$1=$2#')
}

/** Plain, unbranded body so it reads like a personal email from the admin's own inbox (Gmail's default font). */
function plainEmailHtml(safeBodyHtml: string, signature: string): string {
  const text = (value: string) => escapeHtml(value).replace(/\n/g, '<br>')
  return `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.5; color: #222222;">${safeBodyHtml}<br><br>--<br>${text(signature)}</div>`
}

/** Downloads the admin's uploaded files so they're sent as real attachments, not links. */
async function loadAttachments(paths: string[]) {
  if (paths.some((path) => !path.startsWith(ATTACHMENT_PREFIX) || path.includes('..'))) {
    throw new HttpsError('invalid-argument', 'Invalid attachment.')
  }
  return await Promise.all(
    paths.map(async (path) => ({
      filename: path.split('/').pop()!,
      content: (await storage.bucket().file(path).download())[0],
    })),
  )
}

/**
 * The editor marks inserted images with data-storage-path (their src is an admin-only preview URL).
 * Like Gmail, send each as an inline attachment and point the <img> at it by cid.
 */
async function inlineImages(html: string) {
  const imgTag = /<img\b[^>]*\bdata-storage-path="([^"]+)"[^>]*>/gi
  // The attribute is HTML-escaped, so a file name like "a&b.png" arrives as "a&amp;b.png".
  const unescape = (value: string) =>
    value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  const paths = [...new Set([...html.matchAll(imgTag)].map((match) => unescape(match[1])))]
  const files = await loadAttachments(paths)
  const cidByPath = new Map(paths.map((path, index) => [path, `image${index + 1}`]))
  return {
    html: html.replace(
      imgTag,
      (tag: string, path: string) => {
        // Keep the size the admin dragged or picked in the editor.
        const width = /(?:^|[;\s"])width:\s*(\d{1,3}%)/i.exec(tag)?.[1]
        return `<img src="cid:${cidByPath.get(unescape(path))}" alt="" style="${width ? `width: ${width}; ` : ''}max-width: 100%; height: auto;" />`
      },
    ),
    attachments: files.map((file, index) => ({ ...file, inlineContentId: `image${index + 1}` })),
  }
}

/**
 * Admin-only: emails a group like a Gmail group email. Recipients are BCC'd so they can't see each other,
 * the CC list is visible and only on the first batch (so each CC gets one copy), and replies go to the admin.
 */
export const sendGroupEmail = onCall<SendGroupEmailInput>(
  { enforceAppCheck, secrets: [resendApiKey], timeoutSeconds: 540 },
  withSentry(async (request: CallableRequest<SendGroupEmailInput>) => {
    const adminUid = await requireAdmin(request)
    const subject = String(request.data.subject ?? '').trim()
    const body = String(request.data.html ?? '').trim()
    if (!subject || (!/<img\b/i.test(body) && !body.replace(/<[^>]*>|&nbsp;/g, '').trim())) throw new HttpsError('invalid-argument', 'Subject and message are required.')
    const cc = [...new Set((request.data.cc ?? []).map((email) => String(email).trim().toLowerCase()))]
    const invalidCc = cc.filter((email) => !EMAIL_PATTERN.test(email))
    if (invalidCc.length > 0) throw new HttpsError('invalid-argument', `Invalid CC email(s): ${invalidCc.join(', ')}`)
    if (cc.length > 20) throw new HttpsError('invalid-argument', 'CC up to 20 addresses.')

    const { audience, targetMarathonId, targetUserIds } = request.data
    if ((audience === 'marathon' || audience === 'marathon_confirmed') && !targetMarathonId) {
      throw new HttpsError('invalid-argument', 'Choose a marathon.')
    }
    if (audience === 'users' && !targetUserIds?.length) throw new HttpsError('invalid-argument', 'Choose at least one user.')

    const userDocs = await getTargetUserDocs(audience, targetMarathonId, targetUserIds)
    const recipients = [
      ...new Set(
        userDocs
          .map((userDoc) => String(userDoc.data()?.email ?? '').trim().toLowerCase())
          .filter((email) => EMAIL_PATTERN.test(email) && !cc.includes(email)),
      ),
    ]
    if (recipients.length === 0 && cc.length === 0) throw new HttpsError('failed-precondition', 'No one to email in that group.')

    const admin = (await db.collection('users').doc(adminUid).get()).data()
    const adminName = [admin?.firstName, admin?.lastName].filter(Boolean).join(' ') || admin?.displayName || 'ARS Dream'
    const adminEmail = admin?.email ?? (await auth.getUser(adminUid)).email ?? undefined
    const inline = await inlineImages(stripUnsafeHtml(body))
    const attachments = [...inline.attachments, ...(await loadAttachments((request.data.attachmentPaths ?? []).map(String)))]
    if (attachments.reduce((total, file) => total + file.content.length, 0) > MAX_ATTACHMENT_BYTES) {
      throw new HttpsError('invalid-argument', 'Images and attachments add up to more than 25MB.')
    }
    const html = plainEmailHtml(inline.html, `${adminName}\nARS Dream Sports`)

    let remaining = recipients
    let batchCc = cc
    let failed = 0
    do {
      // One slot for `to`, which is the no-reply address, like a BCC blast sent to yourself.
      const batchSize = MAX_RECIPIENTS - 1 - batchCc.length
      const sent = await sendEmail({
        to: NO_REPLY_EMAIL,
        cc: batchCc,
        bcc: remaining.slice(0, batchSize),
        replyTo: adminEmail,
        fromName: `${adminName} | ARS Dream`,
        subject,
        html,
        attachments,
      })
      if (!sent) failed += Math.min(batchSize, remaining.length) + batchCc.length
      remaining = remaining.slice(batchSize)
      batchCc = []
      // Resend's default rate limit is 2 requests/second.
      if (remaining.length > 0) await new Promise((resolve) => setTimeout(resolve, 600))
    } while (remaining.length > 0)

    return { sent: recipients.length + cc.length - failed, failed }
  }),
)
