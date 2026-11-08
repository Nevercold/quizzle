import { findGameByPin } from '../../game/registry'

// Public PIN check before choosing a nickname. Generous limit: a whole class shares one school IP.
export default defineEventHandler((event) => {
  rateLimit(event, 'pin-check', 300, 10 * 60 * 1000)
  const pin = getRouterParam(event, 'pin') ?? ''
  const game = pinSchema.safeParse(pin).success ? findGameByPin(pin) : undefined
  if (!game) throw createError({ statusCode: 404, message: 'Kein laufendes Spiel mit dieser PIN.' })
  return { quizTitle: game.quizTitle }
})
