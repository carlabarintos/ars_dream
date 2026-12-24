/** Banners are designed at 2000 px wide; nothing in the app shows an image wider than that. */
const MAX_WIDTH = 2000

/**
 * A lighter copy of a photo for uploading: at most 2000 px wide, and JPEG unless it has see-through parts. JPEG rather than
 * WebP because these images also go into emails, and Outlook can't show WebP. Returns the file itself if that's no smaller.
 */
export async function shrinkImage(file: File): Promise<Blob> {
  // An SVG is already light, and a GIF would lose its animation.
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return file
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return file

  const scale = Math.min(1, MAX_WIDTH / bitmap.width)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')
  if (!context) return file
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
  const isSeeThrough = data.some((value, index) => index % 4 === 3 && value < 255)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, isSeeThrough ? 'image/png' : 'image/jpeg', 0.85),
  )
  return blob && blob.size < file.size ? blob : file
}
