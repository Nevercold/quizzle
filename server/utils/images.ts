import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import sharp from 'sharp'

import { IMAGE_SIZES, imageFileName } from '../../shared/utils/images'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

// SVG is deliberately excluded: it can reference local files during rasterization
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif'])

export function uploadDir() {
  return resolve(useRuntimeConfig().uploadDir)
}

/**
 * Validates and re-encodes an uploaded image to WebP in all sizes.
 * Re-encoding strips metadata (EXIF/GPS) and anything that isn't pixel data.
 * Returns the content-hash id; identical uploads map to the same files.
 */
export async function processImage(input: Buffer) {
  const options = { limitInputPixels: 50_000_000, failOn: 'error' as const, animated: false }

  let format: string | undefined
  try {
    format = (await sharp(input, options).metadata()).format
  }
  catch {
    throw createError({ statusCode: 400, message: 'Die Datei ist kein gültiges Bild.' })
  }
  if (!format || !ALLOWED_FORMATS.has(format)) {
    throw createError({ statusCode: 400, message: 'Erlaubt sind JPG, PNG, WebP, GIF und AVIF.' })
  }

  const outputs = await Promise.all(IMAGE_SIZES.map(width =>
    sharp(input, options)
      .autoOrient()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true }),
  ))

  const largest = outputs[0]!
  const id = createHash('sha256').update(largest.data).digest('hex').slice(0, 32)

  const dir = uploadDir()
  await mkdir(dir, { recursive: true })
  await Promise.all(outputs.map((out, i) => writeFile(join(dir, imageFileName(id, IMAGE_SIZES[i]!)), out.data)))

  return { id, width: largest.info.width, height: largest.info.height }
}

/** Processes an image and registers it (idempotent for identical images). */
export async function storeImage(input: Buffer, uploadedBy: string) {
  if (input.length > MAX_UPLOAD_BYTES) throw createError({ statusCode: 413, message: 'Das Bild ist zu groß (max. 10 MB).' })
  const image = await processImage(input)
  await useDb().insert(tables.images).values({ ...image, uploadedBy }).onConflictDoNothing()
  return image
}
