import { z } from 'zod'
import type { Question, QuestionType } from './quiz'
import { answerSchema } from './scoring'

// WebSocket protocol between server, projector (host) and players. Messages are small JSON
// objects with a `t` (type) field. Views are complete snapshots per phase, so a reconnecting
// client never needs any history.

export const MAX_PLAYERS = 60
export const PIN_LENGTH = 6
export const NICKNAME_MAX = 20

export type GamePhase = 'lobby' | 'question' | 'reveal' | 'scoreboard' | 'podium' | 'ended'

export const nicknameSchema = z.string().trim()
  .min(1, 'Bitte gib einen Namen ein')
  .max(NICKNAME_MAX, `Maximal ${NICKNAME_MAX} Zeichen`)
  // No control characters / invisible formatting characters
  .refine(n => !/[\p{Cc}\p{Cf}]/u.test(n), 'Ungültige Zeichen')

export const pinSchema = z.string().regex(new RegExp(`^\\d{${PIN_LENGTH}}$`), 'Die PIN hat 6 Ziffern')

// --- client → server ---

export const clientMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('join'), pin: pinSchema, nickname: nicknameSchema }),
  z.object({ t: z.literal('rejoin'), pin: pinSchema, token: z.string().max(100) }),
  z.object({ t: z.literal('host'), sessionId: z.string().max(64), token: z.string().max(100) }),
  z.object({ t: z.literal('answer'), questionIndex: z.int().min(0), answer: answerSchema }),
  z.object({ t: z.literal('control'), action: z.enum(['start', 'reveal', 'next', 'skip', 'pause', 'resume', 'end']) }),
  z.object({ t: z.literal('kick'), playerId: z.string().max(64) }),
  z.object({ t: z.literal('ping') }),
])
export type ClientMessage = z.infer<typeof clientMessageSchema>
export type ControlAction = Extract<ClientMessage, { t: 'control' }>['action']

// --- question data sent to clients (without solution) ---

export interface PublicQuestion {
  index: number
  total: number
  type: QuestionType
  text: string
  code: string | null
  codeLang: string | null
  imageId: string | null
  timeLimitSec: number
  points: number
  /** single/multiple: answer tiles; order: items in shuffled order */
  options?: { id: string, text: string }[]
  estimate?: { min: number, max: number, step: number }
}

/** Solution, revealed after the question */
export interface Solution {
  correctIds?: string[]
  correct?: boolean
  orderIds?: string[]
  estimate?: { correct: number, tolerance: number, zeroDistance: number }
}

/** Answer statistics for the projector after a question */
export interface Distribution {
  answered: number
  /** single/multiple: picks per option id; truefalse: 'true'/'false' */
  counts?: Record<string, number>
  /** order: share of players with the correct item at each position (0..1) */
  positionCorrect?: number[]
  /** estimate: all submitted values */
  values?: number[]
  /** average correctness share 0..1 */
  avgShare: number
}

export interface LeaderboardEntry {
  id: string
  nickname: string
  score: number
  rank: number
  /** Rank before the current question (for ↑2 / ↓1); undefined for new players */
  previousRank?: number
  /** Points from the current/last question */
  gained?: number
}

// --- server → client ---

export interface Timer {
  /** Server timestamp (ms) when the question closes; null while paused */
  deadline: number | null
  /** Remaining ms while paused */
  remainingMs: number | null
  serverNow: number
}

export interface HostView {
  role: 'host'
  phase: GamePhase
  pin: string
  quizTitle: string
  players: { id: string, nickname: string, connected: boolean, score: number }[]
  question?: PublicQuestion
  timer?: Timer
  answeredCount?: number
  solution?: Solution
  distribution?: Distribution
  leaderboard?: LeaderboardEntry[]
  isLastQuestion?: boolean
  /** Reveal only: per-player correctness of the current question (share 0..1, null = no answer) */
  results?: { id: string, nickname: string, share: number | null }[]
  /** Image of the next question, so the projector can preload it during the scoreboard */
  nextImageId?: string | null
}

export interface PlayerView {
  role: 'player'
  phase: GamePhase
  quizTitle: string
  me: { id: string, nickname: string, score: number, rank: number }
  playerCount: number
  question?: PublicQuestion
  timer?: Timer
  /** The player already answered the current question */
  answered?: boolean
  /** After reveal: own result for the question */
  result?: { share: number, points: number, answered: boolean }
  solution?: Solution
  leaderboard?: LeaderboardEntry[]
}

export type ServerMessage
  = | { t: 'welcome', role: 'player', playerId: string, token: string, pin: string }
    | { t: 'welcome', role: 'host' }
    | { t: 'view', view: HostView | PlayerView }
    | { t: 'answers', answeredCount: number, playerCount: number }
    | { t: 'ack', questionIndex: number }
    | { t: 'error', code: 'not_found' | 'full' | 'name_taken' | 'kicked' | 'invalid' | 'closed' | 'unauthorized' | 'too_late', message: string }
    | { t: 'pong' }

/** Strips the solution and shuffles ordering items for players. */
export function toPublicQuestion(q: Question, index: number, total: number, shuffledOrderIds?: string[]): PublicQuestion {
  const base: PublicQuestion = {
    index,
    total,
    type: q.type,
    text: q.text,
    code: q.code ?? null,
    codeLang: q.codeLang ?? null,
    imageId: q.imageId ?? null,
    timeLimitSec: q.timeLimitSec,
    points: q.points,
  }
  switch (q.type) {
    case 'single':
    case 'multiple':
      return { ...base, options: q.options.map(o => ({ id: o.id!, text: o.text })) }
    case 'order': {
      const byId = new Map(q.items.map(i => [i.id!, i.text]))
      const ids = shuffledOrderIds ?? q.items.map(i => i.id!)
      return { ...base, options: ids.map(id => ({ id, text: byId.get(id)! })) }
    }
    case 'estimate':
      return { ...base, estimate: { min: q.estimate.min, max: q.estimate.max, step: q.estimate.step } }
    case 'truefalse':
      return base
  }
}

export function toSolution(q: Question): Solution {
  switch (q.type) {
    case 'single':
    case 'multiple':
      return { correctIds: q.options.filter(o => o.isCorrect).map(o => o.id!) }
    case 'truefalse':
      return { correct: q.correct }
    case 'order':
      return { orderIds: q.items.map(i => i.id!) }
    case 'estimate':
      return { estimate: { correct: q.estimate.correct, tolerance: q.estimate.tolerance, zeroDistance: q.estimate.zeroDistance } }
  }
}
