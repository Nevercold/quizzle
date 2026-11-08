export default defineEventHandler(async (event) => {
  const me = await requireTeacher(event)
  const body = await readBody(event)

  const parsed = quizExportSchema.safeParse(body)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw createError({
      statusCode: 400,
      message: `Datei ungültig: ${issue?.message ?? 'unbekannter Fehler'}${issue?.path.length ? ` (${issue.path.join('.')})` : ''}`,
    })
  }

  // Images are instance-specific and never part of an import
  const row = await createQuiz(me.id, toPortableQuiz(parsed.data.quiz), 'import')
  setResponseStatus(event, 201)
  return { id: row.id }
})
