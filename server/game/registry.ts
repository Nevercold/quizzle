import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { defineWebSocketHandler } from 'h3'
import type { ClientMessage, ServerMessage } from '../../shared/utils/game'
import type { Quiz } from '../../shared/utils/quiz'
import { Game } from './engine'

// Owns all running games (in memory, single instance): PINs, connected sockets, timers and
// persistence of the anonymous result. The game logic itself lives in engine.ts.

// Simplification: in-memory state is lost on restart; scale-out would need a shared store

/** crossws peer (not re-exported by h3, so derived from the hook signature) */
export type Peer = Parameters<NonNullable<Parameters<typeof defineWebSocketHandler>[0]['open']>>[0]

interface Entry {
  game: Game
  hostId: string
  quizId: string
  hostPeers: Set<Peer>
  playerPeers: Map<string, Set<Peer>>
  timer?: ReturnType<typeof setTimeout>
  lastActivity: number
  persisted: boolean
}

interface PeerInfo { gameId: string, role: 'host' | 'player', playerId?: string }

const games = new Map<string, Entry>()
const pins = new Map<string, string>()
const peers = new Map<string, PeerInfo>()

/** Finished games stay a bit so players still see the podium; idle ones are cleaned up. */
const KEEP_ENDED_MS = 30 * 60 * 1000
const MAX_IDLE_MS = 3 * 60 * 60 * 1000

function uniquePin(): string {
  for (let i = 0; i < 100; i++) {
    const pin = String(randomInt(100_000, 1_000_000))
    if (!pins.has(pin)) return pin
  }
  throw createError({ statusCode: 503, message: 'Gerade laufen zu viele Spiele. Bitte später erneut versuchen.' })
}

function send(peer: Peer, msg: ServerMessage) {
  try {
    peer.send(JSON.stringify(msg))
  }
  catch {
    // Socket already closed; it will be removed in onClose
  }
}

// --- lifecycle ---

export async function createGame(opts: { quizId: string, hostId: string, quiz: Quiz }) {
  const pin = uniquePin()
  const row = await useDb().insert(tables.gameSessions).values({
    quizId: opts.quizId,
    hostId: opts.hostId,
    pin,
    quizTitle: opts.quiz.title,
  }).returning().get()

  const game = new Game({
    sessionId: row.id,
    pin,
    quizTitle: opts.quiz.title,
    questions: opts.quiz.questions,
    hostToken: randomBytes(24).toString('base64url'),
  })
  games.set(row.id, { game, hostId: opts.hostId, quizId: opts.quizId, hostPeers: new Set(), playerPeers: new Map(), lastActivity: Date.now(), persisted: false })
  pins.set(pin, row.id)
  return game
}

export function getGameEntry(sessionId: string) {
  return games.get(sessionId)
}

export function pinExists(pin: string) {
  return pins.has(pin)
}

export function findGameByPin(pin: string) {
  const id = pins.get(pin)
  const entry = id ? games.get(id) : undefined
  return entry && entry.game.phase !== 'podium' && entry.game.phase !== 'ended' ? entry.game : undefined
}

function removeGame(id: string) {
  const entry = games.get(id)
  if (!entry) return
  clearTimeout(entry.timer)
  for (const peer of [...entry.hostPeers, ...[...entry.playerPeers.values()].flatMap(s => [...s])]) {
    peers.delete(peer.id)
    peer.close(1000, 'game removed')
  }
  pins.delete(entry.game.pin)
  games.delete(id)
}

async function persist(entry: Entry) {
  const { game } = entry
  const summary = game.summary()
  await useDb().update(tables.gameSessions).set({
    endedAt: new Date(),
    playerCount: summary.playerCount,
    summary: summary.questions,
  }).where(eq(tables.gameSessions.id, game.sessionId))
  entry.persisted = true
}

/** Broadcasts the new state, re-arms the timer and persists finished games. */
function changed(entry: Entry) {
  const { game } = entry
  entry.lastActivity = Date.now()

  const hostView = game.hostView()
  for (const peer of entry.hostPeers) send(peer, { t: 'view', view: hostView })
  for (const [playerId, set] of entry.playerPeers) {
    const view = game.playerView(playerId)
    if (view) for (const peer of set) send(peer, { t: 'view', view })
  }

  clearTimeout(entry.timer)
  const ms = game.msUntilTick()
  if (ms !== null) {
    entry.timer = setTimeout(() => {
      if (game.tick()) changed(entry)
    }, ms)
  }

  if ((game.phase === 'podium' || game.phase === 'ended') && !entry.persisted) {
    persist(entry).catch(err => console.error('[game] could not store result', err))
  }
  if (game.phase === 'ended') {
    setTimeout(() => removeGame(game.sessionId), KEEP_ENDED_MS).unref?.()
  }
}

function sendAnswerCount(entry: Entry) {
  const msg: ServerMessage = { t: 'answers', answeredCount: entry.game.answeredCount(), playerCount: entry.game.players.size }
  for (const peer of entry.hostPeers) send(peer, msg)
}

// Clean up abandoned games (e.g. the browser tab was closed without ending the game)
setInterval(() => {
  const now = Date.now()
  for (const [id, entry] of games) {
    if (now - entry.lastActivity > MAX_IDLE_MS) {
      if (!entry.persisted && entry.game.phase !== 'lobby') persist(entry).catch(() => {})
      removeGame(id)
    }
  }
}, 10 * 60 * 1000).unref?.()

// --- socket handling ---

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

function attachPlayer(entry: Entry, peer: Peer, playerId: string) {
  peers.set(peer.id, { gameId: entry.game.sessionId, role: 'player', playerId })
  const set = entry.playerPeers.get(playerId) ?? new Set()
  set.add(peer)
  entry.playerPeers.set(playerId, set)
}

type Msg<T extends ClientMessage['t']> = Extract<ClientMessage, { t: T }>

function onJoin(peer: Peer, msg: Msg<'join'> | Msg<'rejoin'>) {
  const id = pins.get(msg.pin)
  const entry = id ? games.get(id) : undefined
  if (!entry) return send(peer, { t: 'error', code: 'not_found', message: 'Kein Spiel mit dieser PIN gefunden.' })

  const result = msg.t === 'join' ? entry.game.join(msg.nickname) : entry.game.rejoin(msg.token)
  if (!result.ok) return send(peer, { t: 'error', code: result.code, message: result.message })

  attachPlayer(entry, peer, result.player.id)
  send(peer, { t: 'welcome', role: 'player', playerId: result.player.id, token: result.player.token, pin: entry.game.pin })
  changed(entry)
}

function onHost(peer: Peer, msg: Msg<'host'>) {
  const entry = games.get(msg.sessionId)
  if (!entry || !safeEqual(entry.game.hostToken, msg.token)) {
    return send(peer, { t: 'error', code: 'unauthorized', message: 'Keine Berechtigung für dieses Spiel.' })
  }
  peers.set(peer.id, { gameId: msg.sessionId, role: 'host' })
  entry.hostPeers.add(peer)
  send(peer, { t: 'welcome', role: 'host' })
  send(peer, { t: 'view', view: entry.game.hostView() })
}

function onAnswer(peer: Peer, entry: Entry, playerId: string, msg: Msg<'answer'>) {
  const { game } = entry
  const result = game.submit(playerId, msg.questionIndex, msg.answer)
  if (result === 'too_late') return send(peer, { t: 'error', code: 'too_late', message: 'Zu spät, die Zeit ist abgelaufen.' })
  if (result === 'invalid') return send(peer, { t: 'error', code: 'invalid', message: 'Ungültige Antwort.' })

  // 'already' is acked too: the client may resend after a reconnect
  send(peer, { t: 'ack', questionIndex: msg.questionIndex })
  if (result !== 'ok') return

  if (game.allAnswered()) {
    game.reveal()
    return changed(entry)
  }
  sendAnswerCount(entry)
  // Only this player's view changes (answered = true)
  const view = game.playerView(playerId)
  if (view) for (const p of entry.playerPeers.get(playerId) ?? []) send(p, { t: 'view', view })
}

function onKick(entry: Entry, playerId: string) {
  const kicked = entry.game.kick(playerId)
  if (!kicked) return
  for (const p of entry.playerPeers.get(kicked.id) ?? []) {
    send(p, { t: 'error', code: 'kicked', message: 'Du wurdest aus dem Spiel entfernt.' })
    peers.delete(p.id)
    p.close(4001, 'kicked')
  }
  entry.playerPeers.delete(kicked.id)
  changed(entry)
}

function onControl(entry: Entry, action: Msg<'control'>['action']) {
  const { game } = entry
  const actions: Record<typeof action, () => boolean> = {
    start: () => game.start(),
    reveal: () => game.reveal(),
    next: () => game.next(),
    skip: () => game.skip(),
    pause: () => game.pause(),
    resume: () => game.resume(),
    end: () => (game.end(), true),
  }
  if (actions[action]()) changed(entry)
}

function sendHostView(entry: Entry) {
  const view = entry.game.hostView()
  for (const p of entry.hostPeers) send(p, { t: 'view', view })
}

function onPlayerMessage(peer: Peer, entry: Entry, playerId: string, msg: ClientMessage) {
  const { game } = entry
  switch (msg.t) {
    case 'answer':
      return onAnswer(peer, entry, playerId, msg)
    case 'react':
      // Anonymous on the projector; silently dropped when rate-limited
      if (game.react(playerId)) for (const p of entry.hostPeers) send(p, { t: 'reaction', emoji: msg.emoji })
      return
    case 'pickTeam':
      if (game.pickTeam(playerId, msg.teamId)) changed(entry)
      return
    case 'away':
      // Only the host view changes, and only visibly during the reveal
      if (game.markAway(playerId, msg.questionIndex) && game.phase === 'reveal') sendHostView(entry)
      return
    default:
      return send(peer, { t: 'error', code: 'unauthorized', message: 'Nur die Lehrkraft kann das Spiel steuern.' })
  }
}

function onHostMessage(entry: Entry, msg: ClientMessage) {
  const { game } = entry
  const ok = (done: boolean) => done && changed(entry)
  switch (msg.t) {
    case 'kick': return onKick(entry, msg.playerId)
    case 'control': return onControl(entry, msg.action)
    case 'teams': return ok(game.configureTeams(msg.enabled, msg.count, msg.mode))
    case 'renameTeam': return ok(game.renameTeam(msg.teamId, msg.name))
    case 'moveTeam': return ok(game.moveToTeam(msg.playerId, msg.teamId))
  }
}

export function handleMessage(peer: Peer, msg: ClientMessage) {
  if (msg.t === 'ping') return send(peer, { t: 'pong' })

  if (msg.t === 'join' || msg.t === 'rejoin' || msg.t === 'host') {
    // A socket belongs to exactly one game/role
    if (peers.has(peer.id)) return send(peer, { t: 'error', code: 'invalid', message: 'Bereits verbunden.' })
    return msg.t === 'host' ? onHost(peer, msg) : onJoin(peer, msg)
  }

  // Everything else needs a socket that already joined
  const info = peers.get(peer.id)
  const entry = info ? games.get(info.gameId) : undefined
  if (!info || !entry) return send(peer, { t: 'error', code: 'invalid', message: 'Nicht mit einem Spiel verbunden.' })

  return info.role === 'player' ? onPlayerMessage(peer, entry, info.playerId!, msg) : onHostMessage(entry, msg)
}

export function handleClose(peer: Peer) {
  const info = peers.get(peer.id)
  peers.delete(peer.id)
  const entry = info ? games.get(info.gameId) : undefined
  if (!info || !entry) return

  if (info.role === 'host') {
    entry.hostPeers.delete(peer)
    return
  }
  const set = entry.playerPeers.get(info.playerId!)
  set?.delete(peer)
  if (!set?.size) {
    entry.game.setConnected(info.playerId!, false)
    // A disconnect may complete "everyone answered"
    if (entry.game.phase === 'question' && entry.game.allAnswered()) entry.game.reveal()
    changed(entry)
  }
}
