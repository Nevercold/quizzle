import { beforeEach, describe, expect, it } from 'vitest'
import { Game } from '../server/game/engine'
import type { Question } from '../shared/utils/quiz'
import { AVATARS, REACTION_INTERVAL_MS, TEAM_PRESETS } from '../shared/utils/game'
import { streakBonusRate } from '../shared/utils/scoring'

// Phase 6: streak bonus, teams, avatars, reactions

const single = (id: string): Question => ({
  id, type: 'single', text: id, timeLimitSec: 20, points: 1000,
  options: [{ id: `${id}-r`, text: 'R', isCorrect: true }, { id: `${id}-w`, text: 'W', isCorrect: false }],
})
const questions = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8'].map(single)

let time: number
let game: Game

function join(name: string) {
  const r = game.join(name)
  if (!r.ok) throw new Error(r.message)
  return r.player
}

/** Plays the current question: everyone listed answers instantly (right or wrong), then reveal + scoreboard. */
function play(answers: Record<string, boolean>) {
  const q = questions[game.index]!
  for (const [playerId, right] of Object.entries(answers)) {
    game.submit(playerId, game.index, { type: 'single', id: `${q.id}-${right ? 'r' : 'w'}` })
  }
  game.reveal()
}

function nextQuestion() {
  game.next()
  game.next()
}

beforeEach(() => {
  time = 1_000_000
  game = new Game({ sessionId: 's', pin: '123456', quizTitle: 'Test', questions, hostToken: 'h', now: () => time })
})

describe('streak bonus', () => {
  it('rate: +10 % from 3 in a row, +10 % per further answer, capped at +50 %', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 20].map(streakBonusRate)).toEqual([0, 0, 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.5, 0.5])
  })

  it('adds the bonus from the third correct answer on and resets on a wrong one', () => {
    const anna = join('Anna')
    game.start()
    const scores: number[] = []
    const pattern = [true, true, true, true, false, true]
    pattern.forEach((right, i) => {
      play({ [anna.id]: right })
      scores.push(anna.score)
      if (i < pattern.length - 1) nextQuestion()
    })
    // instant answers = 1000 points each
    expect(scores).toEqual([1000, 2000, 3100, 4300, 4300, 5300])
    expect(anna.streak).toBe(1)
    expect(game.leaderboard()[0]).toMatchObject({ gained: 1000 })
  })

  it('a missed question breaks the streak', () => {
    const anna = join('Anna')
    game.start()
    play({ [anna.id]: true })
    nextQuestion()
    play({ [anna.id]: true })
    nextQuestion()
    play({})
    expect(anna.streak).toBe(0)
  })

  it('shows bonus and streak in the player result and includes the bonus in "gained"', () => {
    const anna = join('Anna')
    game.start()
    for (let i = 0; i < 3; i++) {
      play({ [anna.id]: true })
      if (i < 2) nextQuestion()
    }
    expect(game.playerView(anna.id)).toMatchObject({ result: { points: 1000, bonus: 100, streak: 3 }, me: { streak: 3 } })
    expect(game.leaderboard()[0]!.gained).toBe(1100)
  })
})

describe('teams', () => {
  it('auto mode deals players round-robin and puts new players into the smallest team', () => {
    const [a, b, c] = ['A', 'B', 'C'].map(join)
    expect(game.configureTeams(true, 2, 'auto')).toBe(true)
    expect([a, b, c].map(p => p!.teamId)).toEqual(['t1', 't2', 't1'])
    expect(join('D').teamId).toBe('t2')
    expect(game.teams.map(t => t.name)).toEqual(TEAM_PRESETS.slice(0, 2).map(t => t.name))
  })

  it('self mode: players pick in the lobby, unassigned ones are balanced at start', () => {
    const [a, b, c] = ['A', 'B', 'C'].map(join)
    game.configureTeams(true, 2, 'self')
    expect(a!.teamId).toBeNull()
    expect(game.pickTeam(a!.id, 't1')).toBe(true)
    expect(game.pickTeam(b!.id, 't1')).toBe(true)
    expect(game.pickTeam(c!.id, 'nope')).toBe(false)
    game.start()
    expect(c!.teamId).toBe('t2')
    // Late joiner during the game is assigned automatically
    expect(join('Late').teamId).toBe('t2')
    expect(game.pickTeam(a!.id, 't2')).toBe(false)
  })

  it('players cannot pick teams in auto mode; teacher can move players in the lobby only', () => {
    const a = join('A')
    join('B')
    game.configureTeams(true, 2, 'auto')
    expect(game.pickTeam(a.id, 't2')).toBe(false)
    expect(game.moveToTeam(a.id, 't2')).toBe(true)
    expect(a.teamId).toBe('t2')
    game.start()
    expect(game.moveToTeam(a.id, 't1')).toBe(false)
    expect(game.configureTeams(false, 2, 'auto')).toBe(false)
  })

  it('keeps edited names when the team count changes; switching off clears assignments', () => {
    const a = join('A')
    game.configureTeams(true, 2, 'auto')
    game.renameTeam('t1', 'Die Besten')
    game.configureTeams(true, 3, 'auto')
    expect(game.teams.map(t => t.name)).toEqual(['Die Besten', TEAM_PRESETS[1]!.name, TEAM_PRESETS[2]!.name])
    game.configureTeams(false, 3, 'auto')
    expect(game.teamMode).toBeNull()
    expect(a.teamId).toBeNull()
    expect(game.hostView().teams).toBeUndefined()
  })

  it('team score is the average of its members (fair for uneven sizes), empty teams are left out', () => {
    const [a, b, c] = ['A', 'B', 'C'].map(join)
    game.configureTeams(true, 3, 'self')
    game.pickTeam(a!.id, 't1')
    game.pickTeam(b!.id, 't1')
    game.pickTeam(c!.id, 't2')
    game.start()
    play({ [a!.id]: true, [b!.id]: false, [c!.id]: true })
    const board = game.teamLeaderboard()
    expect(board.map(t => [t.id, t.members, t.score, t.rank, t.gained])).toEqual([
      ['t2', 1, 1000, 1, 1000],
      ['t1', 2, 500, 2, 500],
    ])
    expect(game.hostView().teams).toHaveLength(2)
    expect(game.playerView(a!.id)!.teams).toHaveLength(2)
  })

  it('tracks team position changes from the second question on', () => {
    const [a, b] = ['A', 'B'].map(join)
    game.configureTeams(true, 2, 'auto')
    game.start()
    play({ [a!.id]: true, [b!.id]: false })
    expect(game.teamLeaderboard().every(t => t.previousRank === undefined)).toBe(true)
    nextQuestion()
    play({ [a!.id]: false, [b!.id]: true }) // now tied at 1000
    expect(game.teamLeaderboard().find(t => t.id === 't2')).toMatchObject({ rank: 1, previousRank: 2 })
  })
})

describe('leaving the page', () => {
  it('records players who left during the current question, host view only', () => {
    const a = join('A')
    const b = join('B')
    game.start()
    expect(game.markAway(a.id, 1)).toBe(false) // not the current question
    expect(game.markAway(a.id, 0)).toBe(true)
    expect(game.markAway(a.id, 0)).toBe(false) // once per question
    play({ [a.id]: true, [b.id]: true })
    expect(game.markAway(b.id, 0)).toBe(true) // late report right after the reveal
    expect(game.hostView().results!.map(r => [r.nickname, r.away])).toEqual([['A', true], ['B', true]])
    expect(JSON.stringify(game.playerView(a.id))).not.toContain('away')
    nextQuestion()
    expect(game.markAway(a.id, 0)).toBe(false)
    play({})
    expect(game.hostView().results!.every(r => !r.away)).toBe(true)
  })
})

describe('avatars & reactions', () => {
  it('gives every player a unique avatar while there are enough', () => {
    const avatars = Array.from({ length: 30 }, (_, i) => join(`P${i}`).avatar)
    expect(new Set(avatars).size).toBe(30)
    expect(avatars.every(a => AVATARS.includes(a))).toBe(true)
  })

  it('rate-limits reactions per player', () => {
    const a = join('A')
    const b = join('B')
    expect(game.react(a.id)).toBe(true)
    expect(game.react(a.id)).toBe(false)
    expect(game.react(b.id)).toBe(true)
    time += REACTION_INTERVAL_MS
    expect(game.react(a.id)).toBe(true)
    expect(game.react('unknown')).toBe(false)
  })
})
