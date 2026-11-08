import { eq } from 'drizzle-orm'

export default defineEventHandler(async (event) => {
  const { quiz } = await requireOwnQuiz(event, getRouterParam(event, 'id')!)
  // Questions and answer options are removed via ON DELETE CASCADE
  await useDb().delete(tables.quizzes).where(eq(tables.quizzes.id, quiz.id))
  return { ok: true }
})
