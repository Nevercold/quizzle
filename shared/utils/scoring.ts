import { z } from 'zod'
import { MAX_CHOICE_OPTIONS, MAX_ORDER_ITEMS } from './quiz'
import type { Question } from './quiz'

// Answers sent by players and how they are scored (see PLAN.md, "Scoring").
// Pure functions: used by the game engine on the server and covered by unit tests.

export const answerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('single'), id: z.string().max(64) }),
  z.object({ type: z.literal('multiple'), ids: z.array(z.string().max(64)).min(1).max(MAX_CHOICE_OPTIONS) }),
  z.object({ type: z.literal('truefalse'), value: z.boolean() }),
  z.object({ type: z.literal('order'), ids: z.array(z.string().max(64)).min(2).max(MAX_ORDER_ITEMS) }),
  z.object({ type: z.literal('estimate'), value: z.number().finite() }),
])
export type Answer = z.infer<typeof answerSchema>

/** How correct an answer is, from 0 (wrong) to 1 (fully correct). */
export function answerShare(question: Question, answer: Answer): number {
  if (answer.type !== question.type) return 0

  switch (question.type) {
    case 'single': {
      const a = answer as Extract<Answer, { type: 'single' }>
      return question.options.find(o => o.id === a.id)?.isCorrect ? 1 : 0
    }
    case 'multiple': {
      const a = answer as Extract<Answer, { type: 'multiple' }>
      const chosen = new Set(a.ids)
      const correctIds = new Set(question.options.filter(o => o.isCorrect).map(o => o.id))
      let right = 0
      let wrong = 0
      for (const id of chosen) {
        if (correctIds.has(id)) right++
        else wrong++
      }
      return Math.max(0, (right - wrong) / correctIds.size)
    }
    case 'truefalse': {
      const a = answer as Extract<Answer, { type: 'truefalse' }>
      return a.value === question.correct ? 1 : 0
    }
    case 'order': {
      const a = answer as Extract<Answer, { type: 'order' }>
      const solution = question.items.map(i => i.id)
      // Must be a permutation of the items, otherwise it's not a valid ordering
      if (a.ids.length !== solution.length || new Set(a.ids).size !== solution.length || !a.ids.every(id => solution.includes(id))) return 0
      return a.ids.filter((id, i) => id === solution[i]).length / solution.length
    }
    case 'estimate': {
      const a = answer as Extract<Answer, { type: 'estimate' }>
      const { correct, tolerance, zeroDistance } = question.estimate
      const distance = Math.abs(a.value - correct)
      if (distance <= tolerance) return 1
      if (distance >= zeroDistance) return 0
      return 1 - (distance - tolerance) / (zeroDistance - tolerance)
    }
  }
}

/** Faster answers score more: factor 1.0 at once, falling linearly to 0.5 at the time limit. */
export function timeFactor(elapsedMs: number, limitMs: number): number {
  const ratio = Math.min(1, Math.max(0, elapsedMs / limitMs))
  return 1 - 0.5 * ratio
}

/** An answer keeps the streak alive if it is at least this correct. */
export const STREAK_MIN_SHARE = 0.5

/** Streak bonus on a question's points: +10 % from 3 in a row, +10 % per further answer, at most +50 %. */
export function streakBonusRate(streak: number): number {
  if (streak < 3) return 0
  return Math.min(0.5, (streak - 2) / 10)
}

export function scoreAnswer(question: Question, answer: Answer, elapsedMs: number) {
  const share = answerShare(question, answer)
  const points = Math.round(question.points * share * timeFactor(elapsedMs, question.timeLimitSec * 1000))
  return { share, points }
}
