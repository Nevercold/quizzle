export default defineEventHandler(async (event) => {
  const me = await requireTeacher(event)
  rateLimit(event, 'image-upload', 60, 10 * 60 * 1000)

  // Reject oversized requests before buffering them (multipart overhead is small)
  const length = Number(getRequestHeader(event, 'content-length') ?? 0)
  if (length > MAX_UPLOAD_BYTES + 64 * 1024) {
    throw createError({ statusCode: 413, message: 'Das Bild ist zu groß (max. 10 MB).' })
  }

  const file = (await readMultipartFormData(event))?.find(p => p.name === 'file' && p.filename)
  if (!file) throw createError({ statusCode: 400, message: 'Keine Datei hochgeladen.' })
  if (file.data.length > MAX_UPLOAD_BYTES) throw createError({ statusCode: 413, message: 'Das Bild ist zu groß (max. 10 MB).' })

  const image = await processImage(file.data)
  await useDb().insert(tables.images).values({ ...image, uploadedBy: me.id }).onConflictDoNothing()

  setResponseStatus(event, 201)
  return { id: image.id, width: image.width, height: image.height }
})
