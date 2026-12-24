/**
 * One-off: shrinks the public images uploaded before the app did it itself (src/lib/shrink-image.ts) and lets browsers cache
 * them. Each file keeps its path and download token, so every saved URL still works. Only lists the changes without --write;
 * with it, each original is first saved to --backup. Safe to run again: files already done are skipped.
 *
 *   npm install --no-save sharp
 *   node scripts/shrink-images.mjs                                                   # local emulators
 *   node scripts/shrink-images.mjs --prod                                            # needs GOOGLE_APPLICATION_CREDENTIALS
 *   node scripts/shrink-images.mjs --prod --write --backup ~/ars-dream-image-backup
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { getStorage } from 'firebase-admin/storage'
import sharp from 'sharp'

const args = process.argv.slice(2)
const valueOf = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined)
const prod = args.includes('--prod')
const write = args.includes('--write')
const backup = valueOf('--backup')
const projectId = prod ? 'arsdream-1f00f' : 'demo-ars-dream'
const storageBucket = valueOf('--bucket') ?? `${projectId}.firebasestorage.app`

if (write && !backup) {
  console.error('--write replaces the originals, so it also needs --backup <folder>.')
  process.exit(1)
}
if (prod) {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.error('Set GOOGLE_APPLICATION_CREDENTIALS to a service account JSON path before running with --prod.')
    process.exit(1)
  }
  initializeApp({ credential: applicationDefault(), projectId, storageBucket })
} else {
  process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199'
  initializeApp({ projectId, storageBucket })
}

const CACHE_CONTROL = 'public, max-age=31536000, immutable'
const kb = (bytes) => `${Math.round(bytes / 1024)} KB`

/** Same result as shrinkImage in the app: 2000 px wide at most, JPEG unless see-through, never bigger than before. */
async function shrink(original, contentType) {
  if (!/^image\/(png|jpeg|webp)$/.test(contentType)) return { data: original, contentType }
  const image = sharp(original).rotate().resize({ width: 2000, withoutEnlargement: true })
  const { isOpaque } = await sharp(original).stats()
  const data = await (isOpaque ? image.jpeg({ quality: 85 }) : image.png()).toBuffer()
  return data.length < original.length
    ? { data, contentType: isOpaque ? 'image/jpeg' : 'image/png' }
    : { data: original, contentType }
}

const bucket = getStorage().bucket()
const folders = ['marathon-banners/', 'marathon-packages/', 'marathon-package-offers/']
const listed = await Promise.all(folders.map((prefix) => bucket.getFiles({ prefix })))
const todo = listed.flatMap(([files]) => files).filter((f) => f.metadata.cacheControl !== CACHE_CONTROL && Number(f.metadata.size) > 0)

let before = 0
let after = 0
let failed = 0

async function shrinkFile(file) {
  try {
    const [original] = await file.download()
    const { data, contentType } = await shrink(original, file.metadata.contentType)
    if (write) {
      if (data === original) {
        await file.setMetadata({ cacheControl: CACHE_CONTROL })
      } else {
        const path = join(backup, file.name)
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, original)
        // Custom metadata holds the download token that's part of every saved URL.
        await file.save(data, {
          resumable: false,
          metadata: { contentType, cacheControl: CACHE_CONTROL, metadata: file.metadata.metadata },
        })
      }
    }
    before += original.length
    after += data.length
    console.log(`${kb(original.length)} -> ${kb(data.length)}  ${file.name}`)
  } catch (error) {
    failed++
    console.error(`FAILED ${file.name}: ${error.message}`)
  }
}

const queue = [...todo]
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let file = queue.shift(); file; file = queue.shift()) await shrinkFile(file)
  }),
)
console.log(
  `${write ? 'Changed' : 'Would change'} ${todo.length - failed} images in ${storageBucket}: ${kb(before)} -> ${kb(after)}, ${failed} failed.`,
)
process.exit(failed ? 1 : 0)
