import { desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'

const querySchema = z.object({ scope: z.enum(['mine', 'all']).default('mine') })

export default defineEventHandler(async (event) => {
  const me = await requireTeacher(event)
  const { scope } = await getValidatedQuery(event, querySchema.parse)
  const { quizzes, questions, users } = tables

  const rows = await useDb()
    .select({
      id: quizzes.id,
      title: quizzes.title,
      description: quizzes.description,
      tags: quizzes.tags,
      status: quizzes.status,
      createdVia: quizzes.createdVia,
      updatedAt: quizzes.updatedAt,
      authorId: quizzes.authorId,
      authorName: users.name,
      questionCount: sql<number>`(select count(*) from ${questions} where ${questions.quizId} = ${quizzes.id})`,
    })
    .from(quizzes)
    .innerJoin(users, eq(users.id, quizzes.authorId))
    .where(scope === 'mine' ? eq(quizzes.authorId, me.id) : undefined)
    .orderBy(desc(quizzes.updatedAt))

  return rows.map(r => ({ ...r, isOwner: r.authorId === me.id }))
})
