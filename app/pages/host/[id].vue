<script setup lang="ts">
import { renderSVG } from 'uqr'
import type { ControlAction, HostView, ServerMessage } from '#shared/utils/game'

// Projector view for the teacher: lobby with PIN/QR, questions, reveal, scoreboard, podium.
definePageMeta({ layout: 'projector', middleware: 'auth' })

const route = useRoute()
const id = route.params.id as string
const toast = useToast()

const { data: session, error } = await useFetch<{ id: string, pin: string, quizTitle: string, quizId: string, hostToken: string }>(`/api/sessions/${id}`)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Dieses Spiel läuft nicht (mehr).', fatal: true })

useHead({ title: () => `${session.value?.quizTitle} · Quizzle` })

const view = ref<HostView | null>(null)
const answeredCount = ref(0)

const { status, send } = useGameSocket({
  onOpen: () => send({ t: 'host', sessionId: id, token: session.value!.hostToken }),
  onMessage(msg: ServerMessage) {
    if (msg.t === 'view' && msg.view.role === 'host') {
      view.value = msg.view
      answeredCount.value = msg.view.answeredCount ?? 0
    }
    if (msg.t === 'answers') answeredCount.value = msg.answeredCount
    if (msg.t === 'error') toast.add({ title: msg.message, color: 'error' })
  },
})

const control = (action: ControlAction) => send({ t: 'control', action })

// --- join info ---
const joinUrl = ref('')
const qrSvg = ref('')
onMounted(() => {
  joinUrl.value = `${location.origin}/?pin=${session.value!.pin}`
  qrSvg.value = renderSVG(joinUrl.value, { border: 1 })
})
const pinFormatted = computed(() => session.value?.pin.replace(/(\d{3})(\d{3})/, '$1 $2'))
const joinHost = computed(() => joinUrl.value.replace(/^https?:\/\//, '').replace(/\/\?pin=.*$/, ''))

const { seconds, progress, paused } = useCountdown(() => view.value?.timer, () => view.value?.question?.timeLimitSec)
const connectedCount = computed(() => view.value?.players.filter(p => p.connected).length ?? 0)

// --- primary action (button + Space / → / Enter) ---
const primary = computed<{ label: string, action: ControlAction, icon: string } | null>(() => {
  switch (view.value?.phase) {
    case 'lobby': return view.value.players.length ? { label: 'Spiel starten', action: 'start', icon: 'i-lucide-play' } : null
    case 'question': return { label: 'Auflösen', action: 'reveal', icon: 'i-lucide-eye' }
    case 'reveal': return { label: 'Rangliste', action: 'next', icon: 'i-lucide-trophy' }
    case 'scoreboard': return view.value.isLastQuestion
      ? { label: 'Zum Siegertreppchen', action: 'next', icon: 'i-lucide-crown' }
      : { label: 'Nächste Frage', action: 'next', icon: 'i-lucide-arrow-right' }
    case 'podium': return { label: 'Spiel beenden', action: 'end', icon: 'i-lucide-flag' }
    default: return null
  }
})

defineShortcuts({
  ' ': () => primary.value && control(primary.value.action),
  'arrowright': () => primary.value && control(primary.value.action),
  'enter': () => primary.value && control(primary.value.action),
  'p': () => view.value?.phase === 'question' && control(paused.value ? 'resume' : 'pause'),
})

// --- kick / end ---
const toKick = ref<{ id: string, nickname: string } | null>(null)
function kick() {
  if (toKick.value) send({ t: 'kick', playerId: toKick.value.id })
  toKick.value = null
}
const confirmEnd = ref(false)
function endGame() {
  control('end')
  confirmEnd.value = false
}

async function toggleFullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
</script>

<template>
  <div class="flex-1 flex flex-col p-4 md:p-8 gap-6">
    <!-- Top bar -->
    <header class="flex items-center gap-4">
      <AppLogo />
      <span class="hidden md:inline text-muted truncate">{{ session?.quizTitle }}</span>
      <span class="ml-auto flex items-center gap-2">
        <UBadge
          v-if="status !== 'open'"
          color="warning"
          variant="subtle"
          icon="i-lucide-wifi-off"
        >Verbinde …</UBadge>
        <UBadge
          v-if="view && view.phase !== 'lobby'"
          color="neutral"
          variant="subtle"
          icon="i-lucide-users"
        >{{ connectedCount }}</UBadge>
        <UBadge
          v-if="view && view.phase !== 'lobby'"
          color="neutral"
          variant="outline"
          class="font-mono"
        >PIN {{ pinFormatted }}</UBadge>
        <UTooltip text="Vollbild">
          <UButton
            icon="i-lucide-maximize"
            color="neutral"
            variant="ghost"
            aria-label="Vollbild"
            @click="toggleFullscreen"
          />
        </UTooltip>
        <UButton
          v-if="view && view.phase !== 'ended'"
          icon="i-lucide-x"
          color="neutral"
          variant="ghost"
          @click="confirmEnd = true"
        >Beenden</UButton>
      </span>
    </header>

    <div
      v-if="!view"
      class="flex-1 grid place-items-center text-muted"
    >
      <UIcon
        name="i-lucide-loader-circle"
        class="size-12 animate-spin"
      />
    </div>

    <!-- Lobby -->
    <main
      v-else-if="view.phase === 'lobby'"
      class="flex-1 flex flex-col items-center gap-8"
    >
      <div class="flex flex-col md:flex-row items-center gap-8 md:gap-16">
        <div class="text-center">
          <p class="text-2xl text-muted">
            Geh auf <strong class="text-highlighted">{{ joinHost }}</strong> und gib die PIN ein:
          </p>
          <p class="text-8xl md:text-9xl font-extrabold tracking-wider tabular-nums text-highlighted">
            {{ pinFormatted }}
          </p>
        </div>
        <!-- SVG is generated locally by uqr from our own URL, no user input -->
        <!-- eslint-disable vue/no-v-html -->
        <div
          class="size-56 md:size-64 bg-white rounded-2xl p-3 shadow-lg [&>svg]:size-full"
          v-html="qrSvg"
        />
        <!-- eslint-enable vue/no-v-html -->
      </div>

      <div class="w-full max-w-5xl">
        <p class="text-center text-xl text-muted mb-4">
          {{ view.players.length }} {{ view.players.length === 1 ? 'Person ist' : 'Personen sind' }} dabei
          <span
            v-if="view.players.length"
            class="text-sm"
          >· zum Entfernen anklicken</span>
        </p>
        <div class="flex flex-wrap justify-center gap-3">
          <button
            v-for="p in view.players"
            :key="p.id"
            type="button"
            class="rounded-full bg-elevated px-5 py-2 text-xl font-semibold hover:bg-error/15 hover:line-through transition"
            :class="{ 'opacity-50': !p.connected }"
            @click="toKick = p"
          >
            {{ p.nickname }}
          </button>
        </div>
      </div>
    </main>

    <!-- Question & reveal -->
    <main
      v-else-if="(view.phase === 'question' || view.phase === 'reveal') && view.question"
      class="flex-1 flex flex-col gap-6 max-w-7xl w-full mx-auto"
    >
      <div class="flex items-center gap-4 text-xl text-muted">
        <span>Frage {{ view.question.index + 1 }} / {{ view.question.total }}</span>
        <template v-if="view.phase === 'question'">
          <span class="ml-auto">{{ answeredCount }} / {{ connectedCount }} Antworten</span>
          <span
            class="grid place-items-center size-20 rounded-full text-4xl font-bold tabular-nums"
            :class="seconds <= 5 && !paused ? 'bg-error text-white' : 'bg-primary text-inverted'"
          >
            <UIcon
              v-if="paused"
              name="i-lucide-pause"
              class="size-9"
            />
            <template v-else>{{ seconds }}</template>
          </span>
        </template>
        <span
          v-else
          class="ml-auto"
        >{{ view.distribution?.answered ?? 0 }} Antworten · Ø {{ Math.round((view.distribution?.avgShare ?? 0) * 100) }} % richtig</span>
      </div>
      <UProgress
        v-if="view.phase === 'question'"
        :model-value="progress"
        :color="seconds <= 5 ? 'error' : 'primary'"
      />
      <HostQuestionView
        :question="view.question"
        :solution="view.solution"
        :distribution="view.distribution"
      />
    </main>

    <!-- Scoreboard / podium / ended -->
    <main
      v-else
      class="flex-1 flex flex-col items-center gap-6 max-w-3xl w-full mx-auto"
    >
      <h1 class="text-5xl font-bold text-highlighted">
        {{ view.phase === 'scoreboard' ? 'Rangliste' : view.phase === 'podium' ? '🏆 Siegertreppchen' : 'Spiel beendet' }}
      </h1>
      <ol class="w-full flex flex-col gap-3">
        <li
          v-for="e in view.leaderboard?.slice(0, view.phase === 'scoreboard' ? 10 : 20)"
          :key="e.id"
          class="flex items-center gap-4 rounded-2xl px-6 py-4 text-2xl md:text-3xl"
          :class="e.rank === 1 ? 'bg-primary text-inverted' : 'bg-elevated'"
        >
          <span class="w-12 font-bold tabular-nums">{{ e.rank }}.</span>
          <span class="flex-1 font-semibold truncate">{{ e.nickname }}</span>
          <span class="tabular-nums">{{ e.score.toLocaleString('de-DE') }}</span>
        </li>
      </ol>
      <UButton
        v-if="view.phase === 'ended'"
        :to="`/quizzes/${session?.quizId}`"
        size="xl"
        icon="i-lucide-arrow-left"
      >
        Zurück zum Quiz
      </UButton>
    </main>

    <!-- Controls -->
    <footer
      v-if="view && view.phase !== 'ended'"
      class="flex items-center justify-end gap-3"
    >
      <template v-if="view.phase === 'question'">
        <UButton
          :icon="paused ? 'i-lucide-play' : 'i-lucide-pause'"
          color="neutral"
          variant="outline"
          size="xl"
          @click="control(paused ? 'resume' : 'pause')"
        >
          {{ paused ? 'Weiter' : 'Pause' }}
        </UButton>
        <UButton
          icon="i-lucide-skip-forward"
          color="neutral"
          variant="outline"
          size="xl"
          @click="control('skip')"
        >
          Überspringen
        </UButton>
      </template>
      <UTooltip
        v-if="primary"
        text="Leertaste"
      >
        <UButton
          :icon="primary.icon"
          size="xl"
          @click="control(primary.action)"
        >
          {{ primary.label }}
        </UButton>
      </UTooltip>
    </footer>

    <UModal
      :open="!!toKick"
      title="Person entfernen?"
      :description="toKick ? `„${toKick.nickname}“ wird aus dem Spiel entfernt.` : undefined"
      @update:open="(v: boolean) => { if (!v) toKick = null }"
    >
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            color="neutral"
            variant="ghost"
            @click="toKick = null"
          >
            Abbrechen
          </UButton>
          <UButton
            color="error"
            @click="kick"
          >
            Entfernen
          </UButton>
        </div>
      </template>
    </UModal>

    <UModal
      v-model:open="confirmEnd"
      title="Spiel beenden?"
      description="Alle Spielerinnen und Spieler sehen dann das Endergebnis."
    >
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            color="neutral"
            variant="ghost"
            @click="confirmEnd = false"
          >
            Abbrechen
          </UButton>
          <UButton
            color="error"
            @click="endGame"
          >
            Beenden
          </UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
