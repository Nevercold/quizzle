import { getGameEntry } from '../../game/registry'

// Host credentials for the projector view. Only the teacher who started the game gets them.
export default defineEventHandler(async (event) => {
  const me = await requireTeacher(event)
  const entry = getGameEntry(getRouterParam(event, 'id')!)
  if (!entry || entry.hostId !== me.id) {
    throw createError({ statusCode: 404, message: 'Dieses Spiel läuft nicht (mehr).' })
  }
  const { game } = entry
  return { id: game.sessionId, pin: game.pin, quizTitle: game.quizTitle, quizId: entry.quizId, hostToken: game.hostToken }
})
