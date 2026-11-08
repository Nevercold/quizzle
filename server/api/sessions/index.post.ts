import { z } from 'zod'
import { createGame } from '../../game/registry'

const bodySchema = z.object({ quizId: z.string().max(64) })

// Starts a live game. Any teacher may play any quiz, but only ready ones (drafts must be reviewed first).
export default defineEventHandler(async (event) => {
  const me = await requireTeacher(event)
  rateLimit(event, 'session-create', 30, 10 * 60 * 1000)
  const { quizId } = await readValidatedBody(event, bodySchema.parse)

  const row = await requireQuizRow(quizId)
  if (row.status !== 'ready') {
    throw createError({ statusCode: 400, message: 'Entwürfe können nicht gespielt werden. Stelle das Quiz im Editor auf „Bereit“.' })
  }
  const quiz = await loadQuiz(row)
  if (!quiz.questions.length) throw createError({ statusCode: 400, message: 'Das Quiz hat noch keine Fragen.' })

  const game = await createGame({ quizId: row.id, hostId: me.id, quiz })
  setResponseStatus(event, 201)
  return { id: game.sessionId, pin: game.pin }
})
