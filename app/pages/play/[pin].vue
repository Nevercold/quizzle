<script setup lang="ts">
import type { PlayerView, ServerMessage } from '#shared/utils/game'
import type { Answer } from '#shared/utils/scoring'

// Student view on the phone. Lean on purpose (school Wi-Fi): no heavy components.
const route = useRoute()
const pin = route.params.pin as string
const tokenKey = `quizzle:token:${pin}`
const nicknameKey = `quizzle:nickname:${pin}`

useHead({ title: 'Quizzle' })

const view = ref<PlayerView | null>(null)
const fatal = ref<string | null>(null)
/** Answer waiting for the server's ack (resent after a reconnect) */
const pending = ref<{ questionIndex: number, answer: Answer } | null>(null)
const lastError = ref<string | null>(null)

const { status, send, stop } = useGameSocket({
  onOpen() {
    const token = localStorage.getItem(tokenKey)
    const nickname = sessionStorage.getItem(nicknameKey)
    if (token) send({ t: 'rejoin', pin, token })
    else if (nickname) send({ t: 'join', pin, nickname })
    else navigateTo({ path: '/', query: { pin } })
  },
  onMessage,
})

function onMessage(msg: ServerMessage) {
  switch (msg.t) {
    case 'welcome':
      if (msg.role === 'player') localStorage.setItem(tokenKey, msg.token)
      // Resend an answer that may have been lost while offline
      if (pending.value) send({ t: 'answer', ...pending.value })
      break
    case 'view':
      if (msg.view.role === 'player') view.value = msg.view
      if (msg.view.phase !== 'question') pending.value = null
      break
    case 'ack':
      if (pending.value?.questionIndex === msg.questionIndex) pending.value = null
      break
    case 'error':
      onError(msg.code, msg.message)
      break
  }
}

function onError(code: string, message: string) {
  if (code === 'not_found' && localStorage.getItem(tokenKey)) {
    // Token unknown (e.g. new game with the same PIN): join again with the name, if we have it
    localStorage.removeItem(tokenKey)
    const nickname = sessionStorage.getItem(nicknameKey)
    if (nickname) return send({ t: 'join', pin, nickname })
  }
  if (code === 'name_taken') {
    sessionStorage.removeItem(nicknameKey)
    useToast().add({ title: message, color: 'warning' })
    return navigateTo({ path: '/', query: { pin } })
  }
  if (['not_found', 'kicked', 'closed', 'full'].includes(code)) {
    localStorage.removeItem(tokenKey)
    fatal.value = message
    return stop()
  }
  lastError.value = message
  pending.value = null
}

function submit(answer: Answer) {
  if (!view.value?.question) return
  lastError.value = null
  pending.value = { questionIndex: view.value.question.index, answer }
  send({ t: 'answer', ...pending.value })
}

const answered = computed(() => !!view.value?.answered || !!pending.value)
const { seconds, progress, paused } = useCountdown(() => view.value?.timer, () => view.value?.question?.timeLimitSec)

const feedback = computed(() => {
  const r = view.value?.result
  if (!r) return null
  if (!r.answered) return { icon: 'i-lucide-clock', title: 'Keine Antwort', color: 'text-muted', bg: 'bg-elevated' }
  if (r.share === 1) return { icon: 'i-lucide-party-popper', title: 'Richtig!', color: 'text-success', bg: 'bg-success/10' }
  if (r.share > 0) return { icon: 'i-lucide-thumbs-up', title: 'Teilweise richtig', color: 'text-warning', bg: 'bg-warning/10' }
  return { icon: 'i-lucide-x', title: 'Leider falsch', color: 'text-error', bg: 'bg-error/10' }
})
</script>

<template>
  <div class="w-full max-w-lg min-h-dvh flex flex-col gap-4 py-4">
    <!-- Header -->
    <header
      v-if="view && !fatal"
      class="flex items-center justify-between gap-3 text-sm"
    >
      <span class="font-semibold truncate">{{ view.me.nickname }}</span>
      <span class="flex items-center gap-3 shrink-0">
        <span
          v-if="status !== 'open'"
          class="flex items-center gap-1 text-warning"
        >
          <UIcon
            name="i-lucide-wifi-off"
            class="size-4"
          /> Verbinde …
        </span>
        <span class="tabular-nums font-semibold">{{ view.me.score.toLocaleString('de-DE') }} Pkt.</span>
      </span>
    </header>

    <!-- Fatal: kicked, game over, not found -->
    <div
      v-if="fatal"
      class="flex-1 flex flex-col items-center justify-center gap-4 text-center"
    >
      <UIcon
        name="i-lucide-circle-slash"
        class="size-14 text-muted"
      />
      <p class="text-lg font-medium">
        {{ fatal }}
      </p>
      <UButton to="/">
        Zur Startseite
      </UButton>
    </div>

    <!-- Connecting -->
    <div
      v-else-if="!view"
      class="flex-1 flex flex-col items-center justify-center gap-3 text-muted"
    >
      <UIcon
        name="i-lucide-loader-circle"
        class="size-10 animate-spin"
      />
      Verbinde mit dem Spiel …
    </div>

    <!-- Lobby -->
    <div
      v-else-if="view.phase === 'lobby'"
      class="flex-1 flex flex-col items-center justify-center gap-4 text-center"
    >
      <span class="text-6xl">🎉</span>
      <h1 class="text-2xl font-bold">
        Du bist dabei!
      </h1>
      <p class="text-muted">
        Schau auf den Beamer. Gleich geht's los.
      </p>
      <UBadge
        color="neutral"
        variant="subtle"
        size="lg"
      >
        {{ view.playerCount }} {{ view.playerCount === 1 ? 'Person' : 'Personen' }} im Spiel
      </UBadge>
    </div>

    <!-- Question -->
    <template v-else-if="view.phase === 'question' && view.question">
      <div class="flex items-center justify-between text-sm text-muted">
        <span>Frage {{ view.question.index + 1 }} / {{ view.question.total }}</span>
        <span
          class="font-bold tabular-nums text-lg"
          :class="seconds <= 5 && !paused ? 'text-error' : 'text-default'"
        >
          <UIcon
            v-if="paused"
            name="i-lucide-pause"
            class="size-5 align-middle"
          />
          <template v-else>{{ seconds }}</template>
        </span>
      </div>
      <UProgress
        :model-value="progress"
        size="sm"
        :color="seconds <= 5 ? 'error' : 'primary'"
      />

      <h1 class="text-xl font-semibold leading-snug">
        {{ view.question.text }}
      </h1>
      <pre
        v-if="view.question.code"
        class="text-xs font-mono bg-elevated rounded-lg p-3 overflow-x-auto"
      >{{ view.question.code }}</pre>
      <UModal
        v-if="view.question.imageId"
        fullscreen
        title="Bild"
      >
        <button
          type="button"
          class="self-center cursor-zoom-in"
          aria-label="Bild vergrößern"
        >
          <img
            :src="imageUrl(view.question.imageId, 800)"
            alt=""
            class="rounded-lg max-h-40 object-contain"
          >
        </button>
        <template #body>
          <img
            :src="imageUrl(view.question.imageId, 1600)"
            alt=""
            class="w-full h-full object-contain"
          >
        </template>
      </UModal>

      <div
        v-if="answered"
        class="flex-1 flex flex-col items-center justify-center gap-3 text-center"
      >
        <template v-if="pending">
          <UIcon
            name="i-lucide-loader-circle"
            class="size-10 animate-spin text-muted"
          />
          <p class="text-muted">
            Antwort wird gesendet …
          </p>
        </template>
        <template v-else>
          <UIcon
            name="i-lucide-circle-check"
            class="size-14 text-success"
          />
          <p class="text-lg font-medium">
            Antwort eingeloggt!
          </p>
          <p class="text-muted text-sm">
            Warte auf die anderen …
          </p>
        </template>
      </div>
      <PlayAnswerInput
        v-else
        :question="view.question"
        :disabled="paused || status !== 'open'"
        @submit="submit"
      />
      <p
        v-if="lastError"
        class="text-center text-error text-sm"
      >
        {{ lastError }}
      </p>
    </template>

    <!-- Reveal: own result -->
    <div
      v-else-if="view.phase === 'reveal' && feedback"
      class="flex-1 flex flex-col items-center justify-center gap-4 text-center rounded-2xl p-6"
      :class="feedback.bg"
    >
      <UIcon
        :name="feedback.icon"
        class="size-16"
        :class="feedback.color"
      />
      <h1
        class="text-3xl font-bold"
        :class="feedback.color"
      >
        {{ feedback.title }}
      </h1>
      <p
        v-if="view.result?.points"
        class="text-2xl font-semibold tabular-nums"
      >
        +{{ view.result.points.toLocaleString('de-DE') }} Punkte
      </p>
      <p class="text-muted">
        Platz {{ view.me.rank }} von {{ view.playerCount }}
      </p>
    </div>

    <!-- Scoreboard -->
    <div
      v-else-if="view.phase === 'scoreboard'"
      class="flex-1 flex flex-col items-center justify-center gap-2 text-center"
    >
      <p class="text-muted">
        Du bist auf
      </p>
      <p class="text-6xl font-bold">
        Platz {{ view.me.rank }}
      </p>
      <p class="text-xl tabular-nums">
        {{ view.me.score.toLocaleString('de-DE') }} Punkte
      </p>
    </div>

    <!-- Podium / end -->
    <div
      v-else
      class="flex-1 flex flex-col items-center justify-center gap-4 text-center"
    >
      <span class="text-6xl">{{ view.me.rank === 1 ? '🏆' : view.me.rank <= 3 ? '🥳' : '👏' }}</span>
      <h1 class="text-2xl font-bold">
        {{ view.phase === 'ended' ? 'Spiel beendet' : 'Geschafft!' }}
      </h1>
      <p class="text-lg">
        Platz {{ view.me.rank }} von {{ view.playerCount }} · {{ view.me.score.toLocaleString('de-DE') }} Punkte
      </p>
      <ol
        v-if="view.leaderboard?.length"
        class="w-full max-w-xs flex flex-col gap-1 text-left"
      >
        <li
          v-for="e in view.leaderboard"
          :key="e.id"
          class="flex justify-between rounded-lg px-3 py-2 bg-elevated"
        >
          <span>{{ e.rank }}. {{ e.nickname }}</span>
          <span class="tabular-nums">{{ e.score.toLocaleString('de-DE') }}</span>
        </li>
      </ol>
    </div>
  </div>
</template>
