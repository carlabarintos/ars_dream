// Run after `npm --prefix functions run build`: node scripts/check-shrink-images.mjs
// Saved URLs must keep working (same path and token), originals must be kept, and finished files must be skipped.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

process.env.GCLOUD_PROJECT ??= 'demo-ars-dream'
process.env.FUNCTIONS_EMULATOR = 'true'
const sharp = createRequire(new URL('../functions/package.json', import.meta.url))('sharp')
const { db, storage } = await import('../functions/lib/admin.js')
const { shrinkMarathonImages } = await import('../functions/lib/shrink-marathon-images.js')

const noise = (channels) =>
  sharp({ create: { width: 2400, height: 600, channels, background: { r: 9, g: 9, b: 9, alpha: 0.5 }, noise: { type: 'gaussian', mean: 128, sigma: 30 } } })
const photo = await noise(3).png().toBuffer()
const logo = await sharp({ create: { width: 2400, height: 600, channels: 4, background: { r: 200, g: 9, b: 9, alpha: 0.5 } } }).png({ compressionLevel: 0 }).toBuffer()

const files = new Map()
const log = []
function add(name, data, contentType, cacheControl) {
  const file = {
    name,
    data,
    metadata: { size: String(data.length), contentType, cacheControl, metadata: { firebaseStorageDownloadTokens: `token-${name}` } },
    download: async () => [file.data],
    copy: async (to) => void log.push(['copy', name, to.name]),
    save: async (saved, { metadata }) => {
      log.push(['save', name])
      file.data = saved
      file.metadata = { ...metadata, size: String(saved.length) }
    },
    setMetadata: async (metadata) => {
      log.push(['meta', name])
      Object.assign(file.metadata, metadata)
    },
  }
  files.set(name, file)
}
add('marathon-packages/photo.png', photo, 'image/png')
add('marathon-banners/logo.png', logo, 'image/png')
add('marathon-banners/logo.svg', Buffer.from('<svg/>'), 'image/svg+xml')
add('marathon-banners/broken.png', Buffer.from('not an image'), 'image/png')
add('marathon-banners/empty.png', Buffer.alloc(0), 'image/png')
add('marathon-banners/done.png', photo, 'image/png', 'public, max-age=31536000, immutable')

storage.bucket = () => ({
  getFiles: async ({ prefix }) => [[...files.values()].filter((f) => f.name.startsWith(prefix))],
  file: (name) => ({ name }),
})
let role = 'admin'
db.collection = () => ({ doc: () => ({ get: async () => ({ data: () => ({ role }) }) }) })

const run = () => shrinkMarathonImages.run({ auth: { uid: 'a' }, data: null })
const first = await run()
assert.equal(first.processed, 3)
assert.equal(first.failed, 1)
assert.ok(first.bytesAfter < first.bytesBefore)

const done = files.get('marathon-packages/photo.png')
assert.equal(done.metadata.contentType, 'image/jpeg')
assert.equal((await sharp(done.data).metadata()).width, 2000)
assert.equal(done.metadata.metadata.firebaseStorageDownloadTokens, 'token-marathon-packages/photo.png')
assert.equal((await sharp(files.get('marathon-banners/logo.png').data).metadata()).hasAlpha, true)
assert.equal(files.get('marathon-banners/broken.png').data.toString(), 'not an image')
const photoSteps = log.filter(([, name]) => name === done.name)
assert.deepEqual(photoSteps, [['copy', done.name, `image-originals/${done.name}`], ['save', done.name]])
assert.ok(!log.some(([, name]) => /done|empty|broken/.test(name)))

const second = await run()
assert.equal(second.processed, 0)

role = 'user'
await assert.rejects(run, { code: 'permission-denied' })
console.log('shrink images ok')
process.exit(0)
