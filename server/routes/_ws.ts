import { handleClose, handleMessage } from '../game/registry'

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

    // Joining is limited per client address: a whole class shares one school IP, so the limit is generous,
    // but guessing PINs stays impractical
    if ((parsed.data.t === 'join' || parsed.data.t === 'rejoin') && !hitRateLimit(`ws-join:${clientKey(peer)}`, 200, 60_000)) {
      peer.send(JSON.stringify({ t: 'error', code: 'invalid', message: 'Zu viele Versuche. Bitte kurz warten.' }))
      return
    }

    handleMessage(peer, parsed.data)
  },

  close(peer) {
    handleClose(peer)
  },
})
