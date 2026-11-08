import type { ClientMessage, ServerMessage } from '#shared/utils/game'

/**
 * WebSocket to /_ws with automatic reconnect (school Wi-Fi drops often).
 * `onOpen` runs after every (re)connect, e.g. to send join/rejoin/host again.
 */
export function useGameSocket(handlers: { onOpen: () => void, onMessage: (msg: ServerMessage) => void }) {
  const status = ref<'connecting' | 'open' | 'closed'>('connecting')
  let ws: WebSocket | null = null
  let attempt = 0
  let stopped = false
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined
  let pingTimer: ReturnType<typeof setInterval> | undefined

  function connect() {
    if (stopped) return
    status.value = 'connecting'
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/_ws`
    ws = new WebSocket(url)

    ws.onopen = () => {
      status.value = 'open'
      attempt = 0
      handlers.onOpen()
    }
    ws.onmessage = (event) => {
      try {
        handlers.onMessage(JSON.parse(event.data) as ServerMessage)
      }
      catch {
        // ignore malformed messages
      }
    }
    ws.onclose = () => {
      status.value = 'closed'
      ws = null
      if (stopped) return
      // Back off: 0.5 s, 1 s, 2 s, … max 5 s
      reconnectTimer = setTimeout(connect, Math.min(5000, 500 * 2 ** attempt++))
    }
  }

  function send(msg: ClientMessage): boolean {
    if (ws?.readyState !== WebSocket.OPEN) return false
    ws.send(JSON.stringify(msg))
    return true
  }

  function stop() {
    stopped = true
    clearTimeout(reconnectTimer)
    clearInterval(pingTimer)
    ws?.close()
  }

  // Reconnect immediately when the device comes back (phone screen on, Wi-Fi back)
  function wake() {
    if (document.visibilityState === 'visible' && !ws && !stopped) {
      clearTimeout(reconnectTimer)
      attempt = 0
      connect()
    }
  }

  onMounted(() => {
    connect()
    // Keep proxies from closing idle connections (nginx default: 60 s)
    pingTimer = setInterval(() => send({ t: 'ping' }), 25_000)
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
  })
  onBeforeUnmount(() => {
    stop()
    document.removeEventListener('visibilitychange', wake)
    window.removeEventListener('online', wake)
  })

  return { status, send, stop }
}
