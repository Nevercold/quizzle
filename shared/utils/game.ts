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

export const TEAM_MIN = 2
export const TEAM_MAX = 8
export const TEAM_NAME_MAX = 24
/** Default team names (editable in the lobby) and colors, in team order */
export const TEAM_PRESETS: { name: string, color: string }[] = [
  { name: 'Bugjäger', color: '#dc2626' },
  { name: 'Null Pointer', color: '#2563eb' },
  { name: 'Ctrl+Alt+Elite', color: '#d97706' },
  { name: 'Cache me if you can', color: '#16a34a' },
  { name: 'Die Primärschlüssel', color: '#7c3aed' },
  { name: 'Byte Club', color: '#db2777' },
  { name: 'Root-Rechte', color: '#0891b2' },
  { name: 'Merge-Konflikt', color: '#475569' },
]
export type TeamMode = 'auto' | 'self'

/** Avatars, assigned randomly on join (unique while there are enough) */
export const AVATARS: string[] = [
  '🦊', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🐧', '🦉', '🦄', '🐙', '🦀', '🐢', '🦔', '🦜',
  '🐳', '🦈', '🐝', '🦋', '🐞', '🦖', '🐲', '🦒', '🦓', '🦘', '🦥', '🦦', '🦩', '🐌', '🦇',
  '🐺', '🐻', '🐰', '🐹', '🐭', '🐷', '🐮', '🐔', '🦆', '🦅', '🐊', '🦎', '🐡', '🦑', '🦐',
]

/** Players may react at most once per this interval (server-enforced) */
export const REACTION_INTERVAL_MS = 1000
export const REACTIONS = ['👍', '😂', '😮', '🔥', '❤️', '🤯'] as const
export type Reaction = typeof REACTIONS[number]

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
  // Team mode (host, lobby only): off, or `count` teams assigned automatically / chosen by the players
  z.object({ t: z.literal('teams'), enabled: z.boolean(), count: z.int().min(TEAM_MIN).max(TEAM_MAX), mode: z.enum(['auto', 'self']) }),
  z.object({ t: z.literal('renameTeam'), teamId: z.string().max(16), name: z.string().trim().min(1, 'Bitte gib einen Namen ein').max(TEAM_NAME_MAX, `Maximal ${TEAM_NAME_MAX} Zeichen`) }),
  z.object({ t: z.literal('moveTeam'), playerId: z.string().max(64), teamId: z.string().max(16) }),
  z.object({ t: z.literal('pickTeam'), teamId: z.string().max(16) }),
  z.object({ t: z.literal('react'), emoji: z.enum(REACTIONS) }),
  // Player left the page (app/tab switch) during a question before answering; shown to the teacher on demand
  z.object({ t: z.literal('away'), questionIndex: z.int().min(0) }),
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

/** Anonymous statistics of one question of a played round (stored when the game ends, no nicknames) */
export interface GameSummaryQuestion {
  index: number
  questionId: string | undefined
  type: QuestionType
  text: string
  skipped: boolean
  answered: number
  /** Average correctness 0..1 of those who answered */
  avgShare: number
  /** Share 0..1 of fully correct answers among those who answered */
  fullyCorrect: number
  /** single/multiple: picks per option id; truefalse: 'true'/'false' */
  counts?: Record<string, number>
}

/** A finished round of a quiz (GET /api/quizzes/:id/sessions) */
export interface RoundResult {
  id: string
  startedAt: string
  endedAt: string | null
  playerCount: number
  questions: GameSummaryQuestion[]
}

export interface Team { id: string, name: string, color: string }

export interface TeamEntry extends Team {
  members: number
  /** Average score of the members (fair for uneven team sizes) */
  score: number
  rank: number
  previousRank?: number
  /** Average points of the members from the current/last question */
  gained?: number
}

export interface LeaderboardEntry {
  id: string
  nickname: string
  avatar: string
  teamId: string | null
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
  players: { id: string, nickname: string, avatar: string, teamId: string | null, connected: boolean, score: number }[]
  /** Team mode: null = off */
  teamMode: TeamMode | null
  /** Team mode: all teams with member counts; scores/ranks from scoreboard on */
  teams?: TeamEntry[]
  question?: PublicQuestion
  timer?: Timer
  answeredCount?: number
  solution?: Solution
  distribution?: Distribution
  leaderboard?: LeaderboardEntry[]
  isLastQuestion?: boolean
  /** Reveal only: per-player correctness of the current question (share 0..1, null = no answer) */
  results?: { id: string, nickname: string, share: number | null, away: boolean }[]
  /** Image of the next question, so the projector can preload it during the scoreboard */
  nextImageId?: string | null
}

export interface PlayerView {
  role: 'player'
  phase: GamePhase
  quizTitle: string
  me: { id: string, nickname: string, avatar: string, teamId: string | null, score: number, rank: number, streak: number }
  playerCount: number
  teamMode: TeamMode | null
  /** Team mode: teams (for picking in the lobby and showing the own team); ranked from scoreboard on */
  teams?: TeamEntry[]
  question?: PublicQuestion
  timer?: Timer
  /** The player already answered the current question */
  answered?: boolean
  /** After reveal: own result for the question */
  result?: { share: number, points: number, bonus: number, streak: number, answered: boolean }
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
    | { t: 'reaction', emoji: Reaction }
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
