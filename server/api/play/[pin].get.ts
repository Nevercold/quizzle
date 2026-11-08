import { findGameByPin } from '../../game/registry'

// Public PIN check before choosing a nickname. Only wrong PINs count towards the guessing limit (a whole school
// shares one IP); a coarse flood limit covers everything else.
export default defineEventHandler((event) => {
  const ip = clientIp(event)
  rateLimit(event, 'pin-check', 2000, 10 * 60 * 1000)
  if (pinGuessBlocked(ip)) throw createError({ statusCode: 429, message: 'Zu viele falsche PINs. Bitte kurz warten.' })

  const pin = getRouterParam(event, 'pin') ?? ''
  const game = pinSchema.safeParse(pin).success ? findGameByPin(pin) : undefined
  if (!game) {
    countPinMiss(ip)
    throw createError({ statusCode: 404, message: 'Kein laufendes Spiel mit dieser PIN.' })
  }
  return { quizTitle: game.quizTitle }
})
