import { randomBytes, randomUUID } from 'node:crypto'
import type { Question } from '../../shared/utils/quiz'
import type { GameSummaryQuestion } from '../db/schema'
import { scoreAnswer } from '../../shared/utils/scoring'
import type { Answer } from '../../shared/utils/scoring'
import { MAX_PLAYERS, toPublicQuestion, toSolution } from '../../shared/utils/game'
import type { Distribution, GamePhase, HostView, LeaderboardEntry, PlayerView, Timer } from '../../shared/utils/game'

// Server-authoritative game state machine. Pure logic: no sockets, no DB, injectable clock/random,
// so it can be unit-tested. The registry (registry.ts) owns timers and transport.
//
//   lobby → question → reveal → scoreboard → question … → podium → ended

/** Answers arriving shortly after the deadline still count (network latency on school Wi-Fi). */
export const ANSWER_GRACE_MS = 500

export interface PlayerAnswer { answer: Answer, at: number, share: number, points: number }

export interface Player {
  id: string
  token: string
  nickname: string
  score: number
  connected: boolean
  answers: Map<number, PlayerAnswer>
}

export type JoinResult
  = | { ok: true, player: Player }
    | { ok: false, code: 'closed' | 'full' | 'name_taken' | 'kicked' | 'not_found', message: string }

export type SubmitResult = 'ok' | 'already' | 'too_late' | 'invalid'

export type QuestionStats = GameSummaryQuestion

export interface GameOptions {
  sessionId: string
  pin: string
  quizTitle: string
  questions: Question[]
  hostToken: string
  now?: () => number
  random?: () => number
}

const NAME_KEY = (n: string) => n.trim().toLocaleLowerCase('de')

export class Game {
  readonly sessionId: string
  readonly pin: string
  readonly quizTitle: string
  readonly hostToken: string
  readonly questions: Question[]

  phase: GamePhase = 'lobby'
  index = -1
  readonly players = new Map<string, Player>()
  private readonly kickedTokens = new Set<string>()
  private readonly skipped = new Set<number>()
  private readonly orderShuffles = new Map<number, string[]>()
  /** Ranks when the current question opened, to show position changes afterwards */
  private ranksBefore = new Map<string, number>()

  // Timing of the current question (server clock)
  private startedAt = 0
  private deadline = 0
  private pausedAt: number | null = null
  private pausedTotal = 0

  private readonly now: () => number
  private readonly random: () => number

  constructor(opts: GameOptions) {
    this.sessionId = opts.sessionId
    this.pin = opts.pin
    this.quizTitle = opts.quizTitle
    this.questions = opts.questions
    this.hostToken = opts.hostToken
    this.now = opts.now ?? Date.now
    this.random = opts.random ?? Math.random
  }

  get current(): Question | undefined {
    return this.questions[this.index]
  }

  get isLastQuestion() {
    return this.index >= this.questions.length - 1
  }

  get paused() {
    return this.pausedAt !== null
  }

  // --- players ---

  join(nicknameRaw: string): JoinResult {
    if (this.phase === 'podium' || this.phase === 'ended') return { ok: false, code: 'closed', message: 'Dieses Spiel ist bereits beendet.' }
    if (this.players.size >= MAX_PLAYERS) return { ok: false, code: 'full', message: `Das Spiel ist voll (max. ${MAX_PLAYERS}).` }

    const nickname = nicknameRaw.trim()
    const key = NAME_KEY(nickname)
    for (const p of this.players.values()) {
      if (NAME_KEY(p.nickname) === key) return { ok: false, code: 'name_taken', message: 'Der Name ist schon vergeben.' }
    }

    const player: Player = {
      id: randomUUID(),
      token: randomBytes(24).toString('base64url'),
      nickname,
      score: 0,
      connected: true,
      answers: new Map(),
    }
    this.players.set(player.id, player)
    return { ok: true, player }
  }

  rejoin(token: string): JoinResult {
    if (this.kickedTokens.has(token)) return { ok: false, code: 'kicked', message: 'Du wurdest aus dem Spiel entfernt.' }
    for (const p of this.players.values()) {
      if (p.token === token) {
        p.connected = true
        return { ok: true, player: p }
      }
    }
    return { ok: false, code: 'not_found', message: 'Sitzung nicht gefunden. Bitte neu beitreten.' }
  }

  setConnected(playerId: string, connected: boolean) {
    const p = this.players.get(playerId)
    if (p) p.connected = connected
  }

  kick(playerId: string): Player | undefined {
    const p = this.players.get(playerId)
    if (!p) return undefined
    this.players.delete(playerId)
    this.kickedTokens.add(p.token)
    return p
  }

  // --- flow ---

  start(): boolean {
    if (this.phase !== 'lobby' || this.players.size === 0 || this.questions.length === 0) return false
    this.openQuestion(0)
    return true
  }

  private openQuestion(index: number) {
    // Before the first question everybody shares rank 1, so there is no meaningful "before" to compare with
    this.ranksBefore = index === 0 ? new Map() : new Map(this.leaderboard().map(e => [e.id, e.rank]))
    this.phase = 'question'
    this.index = index
    this.startedAt = this.now()
    this.deadline = this.startedAt + this.questions[index]!.timeLimitSec * 1000
    this.pausedAt = null
    this.pausedTotal = 0

    const q = this.questions[index]!
    if (q.type === 'order') this.orderShuffles.set(index, this.shuffleItems(q.items.map(i => i.id!)))
  }

  /** Shuffled item order that is never the solution itself (otherwise the question is trivial). */
  private shuffleItems(ids: string[]): string[] {
    if (ids.length < 2) return [...ids]
    for (let attempt = 0; attempt < 10; attempt++) {
      const result = [...ids]
      for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1))
        ;[result[i], result[j]] = [result[j]!, result[i]!]
      }
      if (result.some((id, i) => id !== ids[i])) return result
    }
    // Fallback (practically unreachable with a real RNG): rotate by one
    return [...ids.slice(1), ids[0]!]
  }

  submit(playerId: string, questionIndex: number, answer: Answer): SubmitResult {
    const player = this.players.get(playerId)
    const q = this.current
    if (!player || !q) return 'invalid'
    if (player.answers.has(questionIndex)) return 'already'
    if (this.phase !== 'question' || questionIndex !== this.index || this.paused) return 'too_late'

    const at = this.now()
    if (at > this.deadline + ANSWER_GRACE_MS) return 'too_late'
    if (!this.isValidAnswer(q, answer)) return 'invalid'

    const elapsed = at - this.startedAt - this.pausedTotal
    const { share, points } = scoreAnswer(q, answer, elapsed)
    player.answers.set(questionIndex, { answer, at, share, points })
    return 'ok'
  }

  private isValidAnswer(q: Question, answer: Answer): boolean {
    if (answer.type !== q.type) return false
    if (answer.type === 'single') return q.type === 'single' && q.options.some(o => o.id === answer.id)
    if (answer.type === 'multiple') return q.type === 'multiple' && answer.ids.every(id => q.options.some(o => o.id === id))
    if (answer.type === 'estimate') return q.type === 'estimate' && answer.value >= q.estimate.min && answer.value <= q.estimate.max
    return true
  }

  answeredCount(): number {
    let n = 0
    for (const p of this.players.values()) if (p.answers.has(this.index)) n++
    return n
  }

  /** True if every connected player has answered the current question. */
  allAnswered(): boolean {
    const connected = [...this.players.values()].filter(p => p.connected)
    return connected.length > 0 && connected.every(p => p.answers.has(this.index))
  }

  /** Closes the question and books the points. */
  reveal(): boolean {
    if (this.phase !== 'question') return false
    if (this.paused) this.resume()
    for (const p of this.players.values()) p.score += p.answers.get(this.index)?.points ?? 0
    this.phase = 'reveal'
    return true
  }

  /** Called by the registry's timer: closes the question once the time (incl. grace) is up. */
  tick(): boolean {
    if (this.phase !== 'question' || this.paused) return false
    if (this.now() <= this.deadline + ANSWER_GRACE_MS) return false
    return this.reveal()
  }

  /** Milliseconds until tick() should run, or null if no timer is needed. */
  msUntilTick(): number | null {
    if (this.phase !== 'question' || this.paused) return null
    return Math.max(0, this.deadline + ANSWER_GRACE_MS - this.now() + 1)
  }

  next(): boolean {
    if (this.phase === 'reveal') {
      this.phase = 'scoreboard'
      return true
    }
    if (this.phase === 'scoreboard') {
      if (this.isLastQuestion) this.phase = 'podium'
      else this.openQuestion(this.index + 1)
      return true
    }
    return false
  }

  /** Skips the running question without points and continues with the next one. */
  skip(): boolean {
    if (this.phase !== 'question') return false
    this.skipped.add(this.index)
    for (const p of this.players.values()) p.answers.delete(this.index)
    if (this.isLastQuestion) this.phase = 'podium'
    else this.openQuestion(this.index + 1)
    return true
  }

  pause(): boolean {
    if (this.phase !== 'question' || this.paused) return false
    this.pausedAt = this.now()
    return true
  }

  resume(): boolean {
    if (this.pausedAt === null) return false
    const pausedFor = this.now() - this.pausedAt
    this.pausedTotal += pausedFor
    this.deadline += pausedFor
    this.pausedAt = null
    return true
  }

  end() {
    this.phase = 'ended'
  }

  // --- views ---

  leaderboard(limit?: number): LeaderboardEntry[] {
    const sorted = [...this.players.values()].sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname, 'de'))
    const entries: LeaderboardEntry[] = []
    const booked = this.phase === 'reveal' || this.phase === 'scoreboard' || this.phase === 'podium' || this.phase === 'ended'
    sorted.forEach((p, i) => {
      // Standard competition ranking: equal scores share a rank (1, 1, 3)
      const rank = i > 0 && p.score === sorted[i - 1]!.score ? entries[i - 1]!.rank : i + 1
      const entry: LeaderboardEntry = { id: p.id, nickname: p.nickname, score: p.score, rank }
      if (booked) {
        entry.previousRank = this.ranksBefore.get(p.id)
        entry.gained = p.answers.get(this.index)?.points ?? 0
      }
      entries.push(entry)
    })
    return limit ? entries.slice(0, limit) : entries
  }

  private timer(): Timer {
    const now = this.now()
    return {
      deadline: this.paused ? null : this.deadline,
      remainingMs: this.paused ? Math.max(0, this.deadline - this.pausedAt!) : null,
      serverNow: now,
    }
  }

  private publicQuestion() {
    const q = this.current!
    return toPublicQuestion(q, this.index, this.questions.length, this.orderShuffles.get(this.index))
  }

  distribution(index = this.index): Distribution {
    const q = this.questions[index]!
    const answers = [...this.players.values()].map(p => p.answers.get(index)).filter((a): a is PlayerAnswer => !!a)
    const avgShare = answers.length ? answers.reduce((s, a) => s + a.share, 0) / answers.length : 0
    const result: Distribution = { answered: answers.length, avgShare }

    if (q.type === 'single' || q.type === 'multiple') {
      const counts: Record<string, number> = Object.fromEntries(q.options.map(o => [o.id!, 0]))
      for (const { answer } of answers) {
        const ids = answer.type === 'single' ? [answer.id] : answer.type === 'multiple' ? [...new Set(answer.ids)] : []
        for (const id of ids) if (id in counts) counts[id]!++
      }
      result.counts = counts
    }
    else if (q.type === 'truefalse') {
      result.counts = { true: 0, false: 0 }
      for (const { answer } of answers) if (answer.type === 'truefalse') result.counts[String(answer.value)]!++
    }
    else if (q.type === 'order') {
      const solution = q.items.map(i => i.id!)
      result.positionCorrect = solution.map((id, pos) =>
        answers.length ? answers.filter(a => a.answer.type === 'order' && a.answer.ids[pos] === id).length / answers.length : 0)
    }
    else if (q.type === 'estimate') {
      result.values = answers.map(a => (a.answer.type === 'estimate' ? a.answer.value : NaN)).filter(v => !Number.isNaN(v))
    }
    return result
  }

  hostView(): HostView {
    const view: HostView = {
      role: 'host',
      phase: this.phase,
      pin: this.pin,
      quizTitle: this.quizTitle,
      players: [...this.players.values()].map(p => ({ id: p.id, nickname: p.nickname, connected: p.connected, score: p.score })),
    }
    if (this.phase === 'question') {
      view.question = this.publicQuestion()
      view.timer = this.timer()
      view.answeredCount = this.answeredCount()
    }
    if (this.phase === 'reveal') {
      view.question = this.publicQuestion()
      view.solution = toSolution(this.current!)
      view.distribution = this.distribution()
      view.isLastQuestion = this.isLastQuestion
      view.results = [...this.players.values()].map(p => ({
        id: p.id,
        nickname: p.nickname,
        share: p.answers.get(this.index)?.share ?? null,
      }))
    }
    if (this.phase === 'scoreboard') {
      view.leaderboard = this.leaderboard(10)
      view.isLastQuestion = this.isLastQuestion
      view.nextImageId = this.questions[this.index + 1]?.imageId ?? null
    }
    if (this.phase === 'podium' || this.phase === 'ended') view.leaderboard = this.leaderboard()
    return view
  }

  playerView(playerId: string): PlayerView | null {
    const p = this.players.get(playerId)
    if (!p) return null
    const rank = this.leaderboard().find(e => e.id === p.id)!.rank
    const view: PlayerView = {
      role: 'player',
      phase: this.phase,
      quizTitle: this.quizTitle,
      me: { id: p.id, nickname: p.nickname, score: p.score, rank },
      playerCount: this.players.size,
    }
    if (this.phase === 'question') {
      view.question = this.publicQuestion()
      view.timer = this.timer()
      view.answered = p.answers.has(this.index)
    }
    if (this.phase === 'reveal') {
      view.question = this.publicQuestion()
      view.solution = toSolution(this.current!)
      const a = p.answers.get(this.index)
      view.result = { share: a?.share ?? 0, points: a?.points ?? 0, answered: !!a }
    }
    if (this.phase === 'podium' || this.phase === 'ended') view.leaderboard = this.leaderboard(3)
    return view
  }

  /** Anonymous per-question statistics, stored when the game ends (no nicknames). */
  summary(): { playerCount: number, questions: QuestionStats[] } {
    const played = this.phase === 'lobby' ? -1 : this.phase === 'question' ? this.index - 1 : this.index
    const questions: QuestionStats[] = []
    for (let i = 0; i <= played && i < this.questions.length; i++) {
      const q = this.questions[i]!
      const d = this.distribution(i)
      const answers = [...this.players.values()].map(p => p.answers.get(i)).filter((a): a is PlayerAnswer => !!a)
      questions.push({
        index: i,
        questionId: q.id,
        type: q.type,
        text: q.text,
        skipped: this.skipped.has(i),
        answered: d.answered,
        avgShare: d.avgShare,
        fullyCorrect: answers.length ? answers.filter(a => a.share === 1).length / answers.length : 0,
        counts: d.counts,
      })
    }
    return { playerCount: this.players.size, questions }
  }
}
