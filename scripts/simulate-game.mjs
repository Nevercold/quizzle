// Plays a full live game against a running Quizzle server with simulated players (WebSocket bots).
// Useful as smoke test and load test.
//
//   BASE=http://localhost:3000 PLAYERS=30 node scripts/simulate-game.mjs
//
// Needs a teacher session: either the server uses scripts/mock-oidc.mjs as OpenID provider (login is automatic),
// or pass the session cookie of a logged-in browser: COOKIE='nuxt-auth-session=…'
//
// Creates a quiz "Simulation" (all question types), starts a game, lets the bots join and answer
// (random answers, random delay), steps through all phases as host and prints the result.

const BASE = process.env.BASE ?? 'http://localhost:3000'
const PLAYERS = Number(process.env.PLAYERS ?? 10)

const wsUrl = BASE.replace(/^http/, 'ws') + '/_ws'
const sleep = ms => new Promise(r => setTimeout(r, ms))

// --- REST as teacher ---
async function mockLogin() {
  const start = await fetch(`${BASE}/auth/oidc`, { redirect: 'manual' })
  const jar = start.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
  const provider = await fetch(new URL(start.headers.get('location'), BASE), { redirect: 'manual' })
  const callback = provider.headers.get('location')
  if (!callback?.startsWith(`${BASE}/auth/oidc?`)) throw new Error('automatic login needs scripts/mock-oidc.mjs, otherwise set COOKIE')
  const done = await fetch(callback, { redirect: 'manual', headers: { cookie: jar } })
  const session = done.headers.getSetCookie().find(c => c.startsWith('nuxt-auth-session='))
  if (!session) throw new Error(`login failed: ${done.headers.get('location')}`)
  return session.split(';')[0]
}
const cookie = process.env.COOKIE ?? await mockLogin()
const api = async (path, init = {}) => {
  const res = await fetch(`${BASE}${path}`, { ...init, headers: { 'content-type': 'application/json', cookie, ...init.headers } })
  const body = await res.json()
  if (!res.ok) throw new Error(`${path}: ${res.status} ${body.message}`)
  return body
}

const base = { timeLimitSec: 8, points: 1000 }
const { id: quizId } = await api('/api/quizzes', { method: 'POST', body: JSON.stringify({
  title: 'Simulation',
  status: 'ready',
  questions: [
    { ...base, type: 'single', text: 'Single', options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: false }, { text: 'C', isCorrect: false }] },
    { ...base, type: 'multiple', text: 'Multiple', options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: true }, { text: 'C', isCorrect: false }] },
    { ...base, type: 'truefalse', text: 'Wahr/Falsch', correct: true },
    { ...base, type: 'order', text: 'Reihenfolge', items: [{ text: '1' }, { text: '2' }, { text: '3' }] },
    { ...base, type: 'estimate', text: 'Schätzen', estimate: { min: 0, max: 100, step: 1, correct: 50, tolerance: 5, zeroDistance: 25 } },
  ],
}) })
const { id: sessionId, pin } = await api('/api/sessions', { method: 'POST', body: JSON.stringify({ quizId }) })
const { hostToken } = await api(`/api/sessions/${sessionId}`)
console.log(`game ${sessionId}, PIN ${pin}`)

// --- WebSocket helpers ---
function connect(onMessage) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    ws.onopen = () => resolve(ws)
    ws.onerror = reject
    ws.onmessage = e => onMessage(JSON.parse(e.data), ws)
  })
}
const send = (ws, msg) => ws.send(JSON.stringify(msg))

// --- host ---
let hostView
const host = await connect((msg) => {
  if (msg.t === 'view') hostView = msg.view
  if (msg.t === 'error') console.error('host error:', msg.message)
})
send(host, { t: 'host', sessionId, token: hostToken })

// --- players ---
const stats = { joined: 0, acks: 0, errors: {}, maxLatency: 0 }

function randomAnswer(q) {
  const pick = arr => arr[Math.floor(Math.random() * arr.length)]
  switch (q.type) {
    case 'single': return { type: 'single', id: pick(q.options).id }
    case 'multiple': return { type: 'multiple', ids: q.options.filter(() => Math.random() < 0.5).map(o => o.id).concat(q.options[0].id) }
    case 'truefalse': return { type: 'truefalse', value: Math.random() < 0.5 }
    case 'order': return { type: 'order', ids: [...q.options].sort(() => Math.random() - 0.5).map(o => o.id) }
    case 'estimate': return { type: 'estimate', value: Math.round(Math.random() * 100) }
  }
}

const bots = await Promise.all(Array.from({ length: PLAYERS }, async (_, i) => {
  const bot = { answered: new Set(), sentAt: 0 }
  const ws = await connect((msg) => {
    if (msg.t === 'welcome') stats.joined++
    if (msg.t === 'ack') {
      stats.acks++
      stats.maxLatency = Math.max(stats.maxLatency, Date.now() - bot.sentAt)
    }
    if (msg.t === 'error') stats.errors[msg.code] = (stats.errors[msg.code] ?? 0) + 1
    if (msg.t === 'view' && msg.view.phase === 'question' && !msg.view.answered && !bot.answered.has(msg.view.question.index)) {
      const q = msg.view.question
      bot.answered.add(q.index)
      // Most bots answer within 4 s, some never (to exercise the timer)
      if (Math.random() < 0.1) return
      setTimeout(() => {
        bot.sentAt = Date.now()
        send(ws, { t: 'answer', questionIndex: q.index, answer: randomAnswer(q) })
      }, Math.random() * 4000)
    }
    bot.view = msg.t === 'view' ? msg.view : bot.view
  })
  send(ws, { t: 'join', pin, nickname: `Bot ${i + 1}` })
  return { ws, bot }
}))

await sleep(500)
console.log(`joined: ${stats.joined}/${PLAYERS}, lobby shows ${hostView.players.length} players`)

// --- play as host ---
const waitFor = async (phase, timeout = 15_000) => {
  const start = Date.now()
  while (hostView?.phase !== phase) {
    if (Date.now() - start > timeout) throw new Error(`timeout waiting for ${phase}, phase is ${hostView?.phase}`)
    await sleep(50)
  }
}

send(host, { t: 'control', action: 'start' })
for (let i = 0; i < 5; i++) {
  await waitFor('question')
  const started = Date.now()
  await waitFor('reveal')
  const d = hostView.distribution
  console.log(`Q${i + 1} ${hostView.question.type.padEnd(9)} revealed after ${((Date.now() - started) / 1000).toFixed(1)} s, answered ${d.answered}, avg ${(d.avgShare * 100).toFixed(0)} %`)
  send(host, { t: 'control', action: 'next' })
  await waitFor('scoreboard')
  send(host, { t: 'control', action: 'next' })
}
await waitFor('podium')
console.log('podium:', hostView.leaderboard.slice(0, 3).map(e => `${e.rank}. ${e.nickname} (${e.score})`).join(', '))
const someBot = bots[0].bot.view
console.log(`bot 1 sees phase ${someBot.phase}, rank ${someBot.me.rank}, score ${someBot.me.score}`)
console.log(`acks: ${stats.acks}, max ack latency: ${stats.maxLatency} ms, errors:`, stats.errors)

send(host, { t: 'control', action: 'end' })
await sleep(300)
for (const { ws } of bots) ws.close()
host.close()
// KEEP=1 keeps the quiz (and with it the stored game result) for inspection
if (!process.env.KEEP) await api(`/api/quizzes/${quizId}`, { method: 'DELETE' })
console.log('done')
