export default defineEventHandler(async (event) => {
  const me = await requireTeacher(event)
  const quiz = await readValidatedBody(event, quizSchema.parse)

  const row = await createQuiz(me.id, quiz, 'editor')
  setResponseStatus(event, 201)
  return { id: row.id }
})
