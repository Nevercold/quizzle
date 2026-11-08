import { handleClose, handleMessage, pinExists } from '../game/registry'

// Live game WebSocket for projector (host) and players. Protocol: shared/utils/game.ts
const MAX_MESSAGE_BYTES = 4096

function clientKey(peer: { remoteAddress?: string, request?: { headers: Headers } }) {
  // Behind a reverse proxy all sockets come from the proxy; prefer the forwarded client address
  const forwarded = peer.request?.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || peer.remoteAddress || 'unknown'
}

export default defineWebSocketHandler({
  async open() {
    await ensureDb()
  },

  message(peer, message) {
    const text = message.text()
    if (text.length > MAX_MESSAGE_BYTES) return peer.close(1009, 'message too big')

    // Per-socket flood protection
    if (!hitRateLimit(`ws-msg:${peer.id}`, 60, 10_000)) return

    let parsed
    try {
      parsed = clientMessageSchema.safeParse(JSON.parse(text))
    }
    catch {
      return
    }
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      peer.send(JSON.stringify({ t: 'error', code: 'invalid', message: issue?.message ?? 'Ungültige Nachricht' }))
      return
    }

    // Joining: a whole school may share one IP, so only wrong PINs count towards the guessing limit
    // (rejoins carry an unguessable token and are not counted); a coarse flood limit covers the rest
    const msg = parsed.data
    if (msg.t === 'join' || msg.t === 'rejoin') {
      const ip = clientKey(peer)
      if (!hitRateLimit(`ws-join:${ip}`, 2000, 60_000) || (msg.t === 'join' && pinGuessBlocked(ip))) {
        peer.send(JSON.stringify({ t: 'error', code: 'invalid', message: 'Zu viele Versuche. Bitte kurz warten.' }))
        return
      }
      if (msg.t === 'join' && !pinExists(msg.pin)) countPinMiss(ip)
    }

    handleMessage(peer, parsed.data)
  },

  close(peer) {
    handleClose(peer)
  },
})
