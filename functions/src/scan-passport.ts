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

// Reads the passport number, name and dates off each newly uploaded bio page photo, in the background.
// When it can't be read, the runner's profile name and birthday go in as a starting point for an admin
// to finish by hand. Details typed in by hand are kept for the new photo instead of scanning again.
export const onPassportPhotoChange = onDocumentUpdated(
  { document: 'registrations/{registrationId}', memory: '512MiB' },
  withSentry(async (event) => {
    const before = event.data?.before.data()
    const after = event.data?.after.data()
    const photoUrl: string | undefined = after?.passportPhotoUrl
    if (!before || !after || !photoUrl || photoUrl === before.passportPhotoUrl || photoUrl === after.passportScan?.photoUrl) return
    const ref = event.data!.after.ref
    if (after.passportScan?.manual) return void (await ref.update({ passportScan: { ...after.passportScan, photoUrl } }))

    const passport = await readPassport(storagePath(photoUrl)).catch((error) => {
      logger.warn('Passport scan failed', { registrationId: ref.id, error })
      return null
    })
    if (passport) return void (await ref.update({ passportScan: { ...passport, photoUrl } }))
    const profile = (await db.doc(`users/${after.userId}`).get()).data()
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
  }),
)

// Admin, Queue Review: scans the passport photo of every booking that isn't cancelled (photos only
// come in after the deposit) and has no details saved yet
// (e.g. uploaded before scanning existed). Only reads whose check digits pass are saved; the rest
// are left for an admin to type in. Details already saved, scanned or typed, are never touched.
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
      return passportPhotoUrl && status !== 'cancelled' && status !== 'rejected' && (!passportScan || passportScan.failed)
    })

    let read = 0
    // shortcut: 10 at a time keeps well under Vision's per-minute quota; fine for one marathon's runners.
    for (let i = 0; i < todo.length; i += 10) {
      await Promise.all(
        todo.slice(i, i + 10).map(async (doc) => {
          const photoUrl: string = doc.data().passportPhotoUrl
          try {
            const passport = await readPassport(storagePath(photoUrl))
            if (!passport) return
            await doc.ref.update({ passportScan: { ...passport, photoUrl } })
            read++
          } catch (error) {
            logger.warn('Passport scan failed', { registrationId: doc.id, error })
          }
        }),
      )
    }
    return { scanned: todo.length, read }
  }),
)
