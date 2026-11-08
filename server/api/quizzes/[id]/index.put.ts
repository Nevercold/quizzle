export default defineEventHandler(async (event) => {
  const { quiz } = await requireOwnQuiz(event, getRouterParam(event, 'id')!)
  const input = await readValidatedBody(event, quizSchema.parse)

  const row = await updateQuiz(quiz.id, input)
  return { id: row.id, updatedAt: row.updatedAt, quiz: await loadQuiz(row) }
})
