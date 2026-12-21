import { applicationDefault } from 'firebase-admin/app'
import { onDocumentUpdated } from 'firebase-functions/v2/firestore'
import { onCall } from 'firebase-functions/v2/https'
import { logger } from 'firebase-functions'

import { db, storage } from './admin.js'
import { parseMrz } from './mrz.js'
import { requireAdmin } from './require-admin.js'
import { withSentry } from './sentry.js'

const enforceAppCheck = process.env.FUNCTIONS_EMULATOR !== 'true'

async function readText(image: Buffer) {
  const { access_token } = await applicationDefault().getAccessToken()
  const res = await fetch('https://vision.googleapis.com/v1/images:annotate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [{ image: { content: image.toString('base64') }, features: [{ type: 'TEXT_DETECTION' }] }] }),
  })
  if (!res.ok) throw new Error(`Vision API ${res.status}: ${await res.text()}`)
  const json = (await res.json()) as { responses: { fullTextAnnotation?: { text: string } }[] }
  return json.responses[0]?.fullTextAnnotation?.text ?? ''
}

const readPassport = async (path: string) => parseMrz(await readText((await storage.bucket().file(path).download())[0]))

/** "passports/abc/123-photo.jpg" from a Firebase Storage download URL. */
const storagePath = (url: string) => decodeURIComponent(new URL(url).pathname.split('/o/')[1])

/** Reads the photo into the booking's passportScan. Unreadable: saved as failed (never retried), with the
 * runner's profile name and birthday as a starting point for an admin to finish by hand. True if read. */
async function scanInto(ref: FirebaseFirestore.DocumentReference, userId: string, photoUrl: string) {
  const passport = await readPassport(storagePath(photoUrl)).catch((error) => {
    logger.warn('Passport scan failed', { registrationId: ref.id, error })
    return null
  })
  if (passport) {
    await ref.update({ passportScan: { ...passport, photoUrl } })
    return true
  }
  const profile = (await db.doc(`users/${userId}`).get()).data()
  const givenNames = [profile?.firstName, profile?.middleName].filter(Boolean).join(' ')
  await ref.update({
    passportScan: {
      photoUrl,
      failed: true,
      ...(profile?.lastName && { surname: profile.lastName.toUpperCase() }),
      ...(givenNames && { givenNames: givenNames.toUpperCase() }),
      ...(profile?.dateOfBirth && { birthDate: profile.dateOfBirth }),
    },
  })
  return false
}

// Reads the passport number, name and dates off each newly uploaded bio page photo, in the background.
// Details typed in by hand are kept for the new photo instead of scanning again.
export const onPassportPhotoChange = onDocumentUpdated(
  { document: 'registrations/{registrationId}', memory: '512MiB' },
  withSentry(async (event) => {
    const before = event.data?.before.data()
    const after = event.data?.after.data()
    const photoUrl: string | undefined = after?.passportPhotoUrl
    if (!before || !after || !photoUrl || photoUrl === before.passportPhotoUrl || photoUrl === after.passportScan?.photoUrl) return
    const ref = event.data!.after.ref
    if (after.passportScan?.manual) return void (await ref.update({ passportScan: { ...after.passportScan, photoUrl } }))

    await scanInto(ref, after.userId, photoUrl)
  }),
)

// Admin, Queue Review: scans the passport photo of every booking that isn't cancelled (photos only
// come in after the deposit) and was never scanned (e.g. uploaded before scanning existed). Failed
// reads aren't retried: they're left for an admin to type in. Details already saved are never touched.
export const scanConfirmedPassports = onCall<{ marathonId: string }>(
  // Each photo is held ~3 times over (download, base64, request body) while 10 are read at once.
  { enforceAppCheck, timeoutSeconds: 540, memory: '1GiB' },
  withSentry(async (request) => {
    await requireAdmin(request)
    const snapshot = await db
      .collection('registrations')
      .where('marathonId', '==', request.data.marathonId)
      .get()
    const todo = snapshot.docs.filter((doc) => {
      const { passportPhotoUrl, passportScan, status } = doc.data()
      return passportPhotoUrl && status !== 'cancelled' && status !== 'rejected' && !passportScan
    })

    let read = 0
    // shortcut: 10 at a time keeps well under Vision's per-minute quota; fine for one marathon's runners.
    for (let i = 0; i < todo.length; i += 10) {
      await Promise.all(
        todo.slice(i, i + 10).map(async (doc) => {
          try {
            if (await scanInto(doc.ref, doc.data().userId, doc.data().passportPhotoUrl)) read++
          } catch (error) {
            logger.warn('Passport scan failed', { registrationId: doc.id, error })
          }
        }),
      )
    }
    return { scanned: todo.length, read }
  }),
)
