import { logger } from 'firebase-functions'
import { onCall, type CallableRequest } from 'firebase-functions/v2/https'

import { storage } from './admin.js'
import { requireAdmin } from './require-admin.js'
import { withSentry } from './sentry.js'

// The Functions emulator has no real App Check backend to attest against
// (the local demo- project isn't a real Firebase project), so enforcement
// is skipped only there; every deployed environment enforces it.
const enforceAppCheck = process.env.FUNCTIONS_EMULATOR !== 'true'

/** Also what the app sets on new uploads (uploadPublicImage), so it marks a file as already done. */
const CACHE_CONTROL = 'public, max-age=31536000, immutable'
const FOLDERS = ['marathon-banners/', 'marathon-packages/', 'marathon-package-offers/']

/** Same result as shrinkImage in the app: 2000 px wide at most, JPEG unless see-through. Null if there's nothing to gain. */
export async function shrink(original: Buffer, contentType = '') {
  if (!/^image\/(png|jpeg|webp)$/.test(contentType)) return null
  // Loaded here so the other functions, which share index.ts, don't pay for it on every cold start.
  const { default: sharp } = await import('sharp')
  const { isOpaque } = await sharp(original).stats()
  const image = sharp(original).rotate().resize({ width: 2000, withoutEnlargement: true })
  const data = await (isOpaque ? image.jpeg({ quality: 85 }) : image.png()).toBuffer()
  return data.length < original.length ? { data, contentType: isOpaque ? 'image/jpeg' : 'image/png' } : null
}

/**
 * Shrinks the marathon images uploaded before the app did it itself, and lets browsers keep them. Each file keeps its path and
 * download token, so every saved URL still works; originals are copied to image-originals/ first. Files already done are
 * skipped, so it's safe to run again, including after a timeout.
 */
export const shrinkMarathonImages = onCall(
  { enforceAppCheck, timeoutSeconds: 540, memory: '2GiB', cpu: 2, concurrency: 1, maxInstances: 1 },
  withSentry(async (request: CallableRequest) => {
    await requireAdmin(request)

    const bucket = storage.bucket()
    const listed = await Promise.all(FOLDERS.map((prefix) => bucket.getFiles({ prefix })))
    const queue = listed
      .flatMap(([files]) => files)
      .filter((file) => file.metadata.cacheControl !== CACHE_CONTROL && Number(file.metadata.size) > 0)

    const result = { processed: 0, failed: 0, bytesBefore: 0, bytesAfter: 0 }

    async function processFile(file: (typeof queue)[number]) {
      try {
        const [original] = await file.download()
        const smaller = await shrink(original, file.metadata.contentType)
        if (smaller) {
          await file.copy(bucket.file(`image-originals/${file.name}`))
          await file.save(smaller.data, {
            resumable: false,
            // The inner metadata holds the download token that's part of every saved URL.
            metadata: { contentType: smaller.contentType, cacheControl: CACHE_CONTROL, metadata: file.metadata.metadata },
          })
        } else {
          await file.setMetadata({ cacheControl: CACHE_CONTROL })
        }
        result.processed++
        result.bytesBefore += original.length
        result.bytesAfter += (smaller?.data ?? original).length
      } catch (error) {
        result.failed++
        logger.error(`Could not shrink ${file.name}`, error)
      }
    }

    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let file = queue.shift(); file; file = queue.shift()) await processFile(file)
      }),
    )
    return result
  }),
)
