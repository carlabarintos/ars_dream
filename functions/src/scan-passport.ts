import { applicationDefault } from 'firebase-admin/app'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { logger } from 'firebase-functions'

import { db, storage } from './admin.js'
import { parseMrz } from './mrz.js'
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

// Reads the passport number, name and dates off a just-uploaded bio page photo, for the uploader to
// check before saving. null when it can't be read: they type the details in instead.
export const scanPassport = onCall<{ registrationId: string; path: string }>(
  { enforceAppCheck },
  withSentry(async (request) => {
    const { registrationId, path } = request.data
    if (!request.auth) throw new HttpsError('unauthenticated', 'Please sign in.')
    if (typeof path !== 'string' || !path.startsWith(`passports/${registrationId}/`) || path.includes('..')) {
      throw new HttpsError('invalid-argument', 'Not a passport upload.')
    }
    const [registration, user] = await Promise.all([
      db.doc(`registrations/${registrationId}`).get(),
      db.doc(`users/${request.auth.uid}`).get(),
    ])
    if (registration.data()?.userId !== request.auth.uid && user.data()?.role !== 'admin') {
      throw new HttpsError('permission-denied', 'Not your booking.')
    }

    try {
      const [image] = await storage.bucket().file(path).download()
      return parseMrz(await readText(image))
    } catch (error) {
      logger.warn('Passport scan failed', { registrationId, error })
      return null
    }
  }),
)
