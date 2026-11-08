import type { H3Event } from 'h3'
import { asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { stripQuestionIds } from '../../shared/utils/quiz'
import type { CreatedVia, Question, Quiz } from '../../shared/utils/quiz'
import type { QuizRow } from '../db/schema'

type Db = ReturnType<typeof useDb>
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export async function findQuizRow(id: string) {
  return await useDb().select().from(tables.quizzes).where(eq(tables.quizzes.id, id)).get()
}

/** Any teacher may view a quiz (to play or duplicate it). */
export async function requireQuizRow(id: string): Promise<QuizRow> {
  const quiz = await findQuizRow(id)
  if (!quiz) throw createError({ statusCode: 404, message: 'Quiz nicht gefunden' })
  return quiz
}

/** Only the author may change or delete a quiz. */
export function assertQuizOwner(quiz: QuizRow, userId: string) {
  if (quiz.authorId !== userId) {
    throw createError({ statusCode: 403, message: 'Nur die Autorin bzw. der Autor kann dieses Quiz bearbeiten. Du kannst es aber duplizieren.' })
  }
}

export async function requireOwnQuiz(event: H3Event, id: string) {
  const me = await requireTeacher(event)
  const quiz = await requireQuizRow(id)
  assertQuizOwner(quiz, me.id)
  return { me, quiz }
}

/** Quiz summaries for the overview (own quizzes or everyone's). */
export async function listQuizzes(userId: string, scope: 'mine' | 'all') {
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
    .where(scope === 'mine' ? eq(quizzes.authorId, userId) : undefined)
    .orderBy(desc(quizzes.updatedAt))

  return rows.map(r => ({ ...r, isOwner: r.authorId === userId }))
}

/** Loads a quiz with all questions in the shared schema format. */
export async function loadQuiz(row: QuizRow): Promise<Quiz> {
  const db = useDb()
  const questionRows = await db.select().from(tables.questions)
    .where(eq(tables.questions.quizId, row.id))
    .orderBy(asc(tables.questions.position))

  const optionRows = questionRows.length
    ? await db.select().from(tables.answerOptions).where(inArray(tables.answerOptions.questionId, questionRows.map(q => q.id)))
    : []

  return {
    title: row.title,
    description: row.description,
    tags: row.tags,
    status: row.status,
    questions: questionRows.map(q => rowsToQuestion(q, optionRows.filter(o => o.questionId === q.id))),
  }
}

/** Fails with 400 if a question references an image that doesn't exist. */
async function assertImagesExist(tx: Tx, questions: Question[]) {
  const ids = [...new Set(questions.map(q => q.imageId).filter((id): id is string => !!id))]
  if (!ids.length) return
  const found = await tx.select({ id: tables.images.id }).from(tables.images).where(inArray(tables.images.id, ids))
  if (found.length !== ids.length) throw createError({ statusCode: 400, message: 'Ein Bild wurde nicht gefunden. Bitte erneut hochladen.' })
}

/**
 * Replaces all questions of a quiz. Ids sent by the client are kept only if they already
 * belonged to this quiz, so foreign ids can't hijack other rows.
 * Kept questions keep their origin unless listed in `reassign` (e.g. edited by an agent).
 */
export async function replaceQuestions(tx: Tx, quizId: string, questions: Question[], createdVia: CreatedVia, reassign?: Set<string>) {
  await assertImagesExist(tx, questions)

  const existing = await tx.select({ id: tables.questions.id, createdVia: tables.questions.createdVia })
    .from(tables.questions).where(eq(tables.questions.quizId, quizId))
  // Kept questions keep their origin (e.g. "mcp"); new ones get `createdVia`
  const ownQuestions = new Map(existing.map(q => [q.id, q.createdVia]))
  const ownQuestionIds = new Set(ownQuestions.keys())
  const ownOptionIds = new Set(existing.length
    ? (await tx.select({ id: tables.answerOptions.id }).from(tables.answerOptions)
        .where(inArray(tables.answerOptions.questionId, [...ownQuestionIds]))).map(o => o.id)
    : [])

  await tx.delete(tables.questions).where(eq(tables.questions.quizId, quizId))

  for (const [position, q] of questions.entries()) {
    const { question, options } = questionToRows(q, quizId, position, createdVia)
    if (question.id && ownQuestions.has(question.id)) {
      if (!reassign?.has(question.id)) question.createdVia = ownQuestions.get(question.id)!
    }
    else delete question.id
    const inserted = await tx.insert(tables.questions).values(question).returning({ id: tables.questions.id }).get()

    if (options.length) {
      await tx.insert(tables.answerOptions).values(options.map(o => ({
        ...o,
        id: o.id && ownOptionIds.has(o.id) ? o.id : undefined,
        questionId: inserted.id,
      })))
    }
  }
}

export async function createQuiz(authorId: string, quiz: Quiz, createdVia: CreatedVia) {
  return await useDb().transaction(async (tx) => {
    const row = await tx.insert(tables.quizzes).values({
      authorId,
      title: quiz.title,
      description: quiz.description ?? null,
      tags: quiz.tags,
      status: quiz.status,
      createdVia,
    }).returning().get()
    // New quiz: never keep client-provided ids
    await replaceQuestions(tx, row.id, quiz.questions.map(stripQuestionIds), createdVia)
    return row
  })
}

export async function updateQuiz(id: string, quiz: Quiz, createdVia: CreatedVia = 'editor', reassign?: Set<string>) {
  return await useDb().transaction(async (tx) => {
    const row = await tx.update(tables.quizzes).set({
      title: quiz.title,
      description: quiz.description ?? null,
      tags: quiz.tags,
      status: quiz.status,
      updatedAt: new Date(),
    }).where(eq(tables.quizzes.id, id)).returning().get()
    await replaceQuestions(tx, id, quiz.questions, createdVia, reassign)
    return row
  })
}
