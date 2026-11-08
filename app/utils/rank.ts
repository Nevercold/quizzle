import type { LeaderboardEntry, TeamEntry } from '#shared/utils/game'

/** One row of a ranking on the projector: a player (with avatar) or a team (with color). */
export interface RankRow {
  id: string
  name: string
  avatar?: string
  color?: string
  /** e.g. member count of a team */
  detail?: string
  score: number
  rank: number
  previousRank?: number
  gained?: number
}

export function playerRows(entries: LeaderboardEntry[]): RankRow[] {
  return entries.map(e => ({ id: e.id, name: e.nickname, avatar: e.avatar, score: e.score, rank: e.rank, previousRank: e.previousRank, gained: e.gained }))
}

export function teamRows(entries: TeamEntry[]): RankRow[] {
  return entries.map(t => ({
    id: t.id,
    name: t.name,
    color: t.color,
    detail: `${t.members} ${t.members === 1 ? 'Person' : 'Personen'}`,
    score: t.score,
    rank: t.rank,
    previousRank: t.previousRank,
    gained: t.gained,
  }))
}
