import { eq } from 'drizzle-orm'

export default defineEventHandler(async (event) => {
  const me = await requireTeacher(event)
  const row = await requireQuizRow(getRouterParam(event, 'id')!)

  const author = await useDb().select({ name: tables.users.name }).from(tables.users).where(eq(tables.users.id, row.authorId)).get()

  return {
    id: row.id,
    isOwner: row.authorId === me.id,
    authorName: author?.name ?? '',
    createdVia: row.createdVia,
    updatedAt: row.updatedAt,
    quiz: await loadQuiz(row),
  }
})
