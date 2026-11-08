import { and, desc, eq, isNotNull } from 'drizzle-orm'
import type { RoundResult } from '#shared/utils/game'

// Finished rounds of a quiz that the current teacher played (anonymous per-question statistics).
// Rounds of other teachers stay private to them, even for shared quizzes.
const MAX_ROUNDS = 20

export default defineEventHandler(async (event): Promise<RoundResult[]> => {
  const me = await requireTeacher(event)
  const quizId = getRouterParam(event, 'id')!
  const s = tables.gameSessions

  const rows = await useDb().select().from(s)
    .where(and(eq(s.quizId, quizId), eq(s.hostId, me.id), isNotNull(s.summary)))
    .orderBy(desc(s.startedAt))
    .limit(MAX_ROUNDS)

  return rows.map(r => ({
    id: r.id,
    startedAt: r.startedAt.toISOString(),
    endedAt: r.endedAt?.toISOString() ?? null,
    playerCount: r.playerCount,
    questions: r.summary ?? [],
  }))
})
