import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Public on purpose: students need images without an account. Ids are unguessable content hashes.
const FILE_PATTERN = /^[a-f0-9]{32}-(?:1600|800)\.webp$/

export default defineEventHandler(async (event) => {
  const file = getRouterParam(event, 'file') ?? ''
  if (!FILE_PATTERN.test(file)) throw createError({ statusCode: 404 })

  let data: Buffer
  try {
    data = await readFile(join(uploadDir(), file))
  }
  catch {
    throw createError({ statusCode: 404 })
  }

  setResponseHeaders(event, {
    'content-type': 'image/webp',
    // Content-addressed file name: safe to cache forever
    'cache-control': 'public, max-age=31536000, immutable',
  })
  return data
})
