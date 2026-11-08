import { beforeEach, describe, expect, it } from 'vitest'
import { ANSWER_GRACE_MS, Game } from '../server/game/engine'
import type { Question } from '../shared/utils/quiz'
import { MAX_PLAYERS } from '../shared/utils/game'

const questions: Question[] = [
  { id: 'q1', type: 'single', text: 'Q1', timeLimitSec: 20, points: 1000, options: [
    { id: 'a', text: 'A', isCorrect: true }, { id: 'b', text: 'B', isCorrect: false },
  ] },
  { id: 'q2', type: 'order', text: 'Q2', timeLimitSec: 10, points: 1000, items: [{ id: 'x', text: 'X' }, { id: 'y', text: 'Y' }, { id: 'z', text: 'Z' }] },
  { id: 'q3', type: 'estimate', text: 'Q3', timeLimitSec: 10, points: 1000, estimate: { min: 0, max: 100, step: 1, correct: 50, tolerance: 0, zeroDistance: 10 } },
]

let time: number
let game: Game

function createGame(random = Math.random) {
  return new Game({ sessionId: 's', pin: '123456', quizTitle: 'Test', questions, hostToken: 'h', now: () => time, random })
}

function join(name: string) {
  const r = game.join(name)
  if (!r.ok) throw new Error(r.message)
  return r.player
}

beforeEach(() => {
  time = 1_000_000
  game = createGame()
})

describe('lobby & players', () => {
  it('rejects duplicate nicknames case-insensitively and trims', () => {
    join('Anna')
    expect(game.join(' anna ')).toMatchObject({ ok: false, code: 'name_taken' })
  })

  it('limits the number of players', () => {
    for (let i = 0; i < MAX_PLAYERS; i++) join(`P${i}`)
    expect(game.join('zu viel')).toMatchObject({ ok: false, code: 'full' })
  })

  it('needs at least one player to start', () => {
    expect(game.start()).toBe(false)
    join('Anna')
    expect(game.start()).toBe(true)
    expect(game.phase).toBe('question')
  })

  it('rejoins with the token and keeps the score', () => {
    const p = join('Anna')
    game.setConnected(p.id, false)
    const again = game.rejoin(p.token)
    expect(again).toMatchObject({ ok: true })
    expect(again.ok && again.player.id).toBe(p.id)
    expect(game.rejoin('unknown')).toMatchObject({ ok: false, code: 'not_found' })
  })

  it('kicked players cannot rejoin with their token', () => {
    const p = join('Störer')
    game.kick(p.id)
    expect(game.players.size).toBe(0)
    expect(game.rejoin(p.token)).toMatchObject({ ok: false, code: 'kicked' })
  })
})

describe('answering & scoring', () => {
  it('scores by correctness and speed, books points only on reveal', () => {
    const anna = join('Anna')
    const ben = join('Ben')
    game.start()

    expect(game.submit(anna.id, 0, { type: 'single', id: 'a' })).toBe('ok')
    time += 10_000
    expect(game.submit(ben.id, 0, { type: 'single', id: 'a' })).toBe('ok')

    // Not visible before the reveal
    expect(game.players.get(anna.id)!.score).toBe(0)
    game.reveal()
    expect(game.players.get(anna.id)!.score).toBe(1000)
    expect(game.players.get(ben.id)!.score).toBe(750)
  })

  it('accepts one answer per question only', () => {
    const anna = join('Anna')
    game.start()
    expect(game.submit(anna.id, 0, { type: 'single', id: 'a' })).toBe('ok')
    expect(game.submit(anna.id, 0, { type: 'single', id: 'b' })).toBe('already')
  })

  it('rejects late answers after the grace period and answers for other questions', () => {
    const anna = join('Anna')
    const ben = join('Ben')
    game.start()
    expect(game.submit(anna.id, 1, { type: 'single', id: 'a' })).toBe('too_late')
    time += 20_000 + ANSWER_GRACE_MS + 1
    expect(game.submit(ben.id, 0, { type: 'single', id: 'a' })).toBe('too_late')
  })

  it('accepts answers within the grace period', () => {
    const anna = join('Anna')
    game.start()
    time += 20_000 + ANSWER_GRACE_MS - 1
    expect(game.submit(anna.id, 0, { type: 'single', id: 'a' })).toBe('ok')
  })

  it('rejects answers of the wrong type or with unknown options', () => {
    const anna = join('Anna')
    game.start()
    expect(game.submit(anna.id, 0, { type: 'truefalse', value: true })).toBe('invalid')
    expect(game.submit(anna.id, 0, { type: 'single', id: 'nope' })).toBe('invalid')
  })

  it('detects when all connected players answered', () => {
    const anna = join('Anna')
    const ben = join('Ben')
    game.start()
    game.submit(anna.id, 0, { type: 'single', id: 'a' })
    expect(game.allAnswered()).toBe(false)
    game.setConnected(ben.id, false)
    expect(game.allAnswered()).toBe(true)
  })
})

describe('timer, pause & flow', () => {
  it('reveals via tick once the deadline (plus grace) has passed', () => {
    join('Anna')
    game.start()
    time += 20_000
    expect(game.tick()).toBe(false)
    time += ANSWER_GRACE_MS + 1
    expect(game.tick()).toBe(true)
    expect(game.phase).toBe('reveal')
  })

  it('pause stops the clock and does not count for the time bonus', () => {
    const anna = join('Anna')
    game.start()
    time += 5_000
    game.pause()
    expect(game.submit(anna.id, 0, { type: 'single', id: 'a' })).toBe('too_late')
    time += 60_000
    expect(game.tick()).toBe(false)
    game.resume()
    expect(game.submit(anna.id, 0, { type: 'single', id: 'a' })).toBe('ok')
    game.reveal()
    // 5 s of 20 s elapsed → factor 0.875
    expect(game.players.get(anna.id)!.score).toBe(875)
  })

  it('goes question → reveal → scoreboard → next question → … → podium', () => {
    join('Anna')
    game.start()
    expect(game.index).toBe(0)
    game.reveal()
    expect(game.next()).toBe(true)
    expect(game.phase).toBe('scoreboard')
    game.next()
    expect([game.phase, game.index]).toEqual(['question', 1])
    game.reveal()
    game.next()
    game.next()
    expect([game.phase, game.index]).toEqual(['question', 2])
    game.reveal()
    game.next()
    expect(game.isLastQuestion).toBe(true)
    game.next()
    expect(game.phase).toBe('podium')
    expect(game.join('Spät')).toMatchObject({ ok: false, code: 'closed' })
  })

  it('skip drops the question without points', () => {
    const anna = join('Anna')
    game.start()
    game.submit(anna.id, 0, { type: 'single', id: 'a' })
    game.skip()
    expect([game.phase, game.index]).toEqual(['question', 1])
    expect(game.players.get(anna.id)!.score).toBe(0)
    expect(game.summary().questions[0]).toMatchObject({ skipped: true, answered: 0 })
  })
})

describe('views', () => {
  it('never sends the solution to players while the question is open', () => {
    const anna = join('Anna')
    game.start()
    const view = game.playerView(anna.id)!
    expect(view.solution).toBeUndefined()
    expect(JSON.stringify(view)).not.toContain('isCorrect')
    expect(game.hostView().solution).toBeUndefined()
  })

  it('shuffles ordering items, never in solution order', () => {
    game = createGame(() => 0.999) // would keep the original order
    join('Anna')
    game.start()
    game.reveal()
    game.next()
    game.next()
    const ids = game.hostView().question!.options!.map(o => o.id)
    expect(ids).not.toEqual(['x', 'y', 'z'])
    expect([...ids].sort()).toEqual(['x', 'y', 'z'])
  })

  it('ranks with ties (1, 1, 3)', () => {
    const a = join('Anna')
    const b = join('Ben')
    join('Cem')
    game.start()
    game.submit(a.id, 0, { type: 'single', id: 'a' })
    game.submit(b.id, 0, { type: 'single', id: 'a' })
    game.reveal()
    expect(game.leaderboard().map(e => [e.nickname, e.rank])).toEqual([['Anna', 1], ['Ben', 1], ['Cem', 3]])
  })

  it('reveal view contains solution, distribution and own result', () => {
    const a = join('Anna')
    const b = join('Ben')
    game.start()
    game.submit(a.id, 0, { type: 'single', id: 'a' })
    game.submit(b.id, 0, { type: 'single', id: 'b' })
    game.reveal()
    expect(game.hostView()).toMatchObject({ solution: { correctIds: ['a'] }, distribution: { answered: 2, counts: { a: 1, b: 1 }, avgShare: 0.5 } })
    expect(game.playerView(b.id)).toMatchObject({ result: { share: 0, points: 0, answered: true } })
  })

  it('reveal host view lists per-player results, players never see them', () => {
    const a = join('Anna')
    const b = join('Ben')
    join('Cem')
    game.start()
    expect(game.hostView().results).toBeUndefined()
    game.submit(a.id, 0, { type: 'single', id: 'a' })
    game.submit(b.id, 0, { type: 'single', id: 'b' })
    game.reveal()
    expect(game.hostView().results!.map(r => [r.nickname, r.share])).toEqual([['Anna', 1], ['Ben', 0], ['Cem', null]])
    expect(JSON.stringify(game.playerView(a.id))).not.toContain('Ben')
  })

  it('reports position changes and points of the last question', () => {
    const a = join('Anna')
    const b = join('Ben')
    game.start()
    time += 10_000
    game.submit(a.id, 0, { type: 'single', id: 'a' }) // 750 points
    game.reveal()
    expect(game.leaderboard().every(e => e.previousRank === undefined)).toBe(true) // no ranking before question 1
    game.next()
    game.next() // question 2: Anna 1st (750), Ben 2nd (0)
    game.submit(b.id, 1, { type: 'order', ids: ['x', 'y', 'z'] }) // 1000 points
    game.submit(a.id, 1, { type: 'order', ids: ['y', 'z', 'x'] }) // no item in place → 0 points
    game.reveal()
    const board = game.leaderboard()
    const ben = board.find(e => e.nickname === 'Ben')!
    expect(ben).toMatchObject({ rank: 1, previousRank: 2, gained: 1000 })
    expect(board.find(e => e.nickname === 'Anna')).toMatchObject({ rank: 2, previousRank: 1, gained: 0 })
  })

  it('offers the next image for preloading on the scoreboard', () => {
    game = new Game({ sessionId: 's', pin: '1', quizTitle: 'T', hostToken: 'h', now: () => time, questions: [
      questions[0]!,
      { ...questions[0]!, id: 'q9', imageId: 'img123' },
    ] })
    join('Anna')
    game.start()
    game.reveal()
    game.next()
    expect(game.hostView().nextImageId).toBe('img123')
  })

  it('summary contains no nicknames', () => {
    join('Geheimname')
    game.start()
    game.reveal()
    expect(JSON.stringify(game.summary())).not.toContain('Geheimname')
  })
})
