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
// Per-player results stay hidden until the teacher chooses to show them (nobody is exposed by default)
const showResults = ref(false)
watch(() => view.value?.phase, () => (showResults.value = false))
const awayNames = computed(() => view.value?.results?.filter(r => r.away).map(r => r.nickname) ?? [])

// Preload the next question's image while the scoreboard is shown (no wait when it appears)
useHead({
  link: () => view.value?.phase === 'scoreboard' && view.value.nextImageId
    ? [{ rel: 'preload', as: 'image', href: imageUrl(view.value.nextImageId, 1600) }]
    : [],
})

const { status, send } = useGameSocket({
  onOpen: () => send({ t: 'host', sessionId: id, token: session.value!.hostToken }),
  onMessage(msg: ServerMessage) {
    if (msg.t === 'view' && msg.view.role === 'host') {
      view.value = msg.view
      answeredCount.value = msg.view.answeredCount ?? 0
    }
    if (msg.t === 'answers') answeredCount.value = msg.answeredCount
    if (msg.t === 'reaction') reactions.value?.add(msg.emoji)
    if (msg.t === 'error') toast.add({ title: msg.message, color: 'error' })
  },
})

const reactions = useTemplateRef('reactions')

const control = (action: ControlAction) => send({ t: 'control', action })

// --- join info ---
const joinUrl = ref('')
const qrSvg = ref('')
onMounted(() => {
  joinUrl.value = `${location.origin}/?pin=${session.value!.pin}`
  // border 4 = the quiet zone the QR spec asks for: scanners need it, and the rounded corners of the box
  // stay clear of the finder patterns. crispEdges: no anti-aliased seams between modules when scaled.
  qrSvg.value = renderSVG(joinUrl.value, { border: 4 }).replace('<svg ', '<svg shape-rendering="crispEdges" ')
})
const pinFormatted = computed(() => session.value?.pin.replace(/(\d{3})(\d{3})/, '$1 $2'))
const joinHost = computed(() => joinUrl.value.replace(/^https?:\/\//, '').replace(/\/\?pin=.*$/, ''))

const { seconds, progress, paused } = useCountdown(() => view.value?.timer, () => view.value?.question?.timeLimitSec)
const connectedCount = computed(() => view.value?.players.filter(p => p.connected).length ?? 0)

// --- sounds (projector only) ---
const { muted, play } = useSounds()
// Keyed by phase + question, so skipping straight to the next question also plays the start sound
watch(() => view.value && `${view.value.phase}:${view.value.question?.index ?? ''}`, (key, before) => {
  if (!key || !before || key === before) return
  const phase = view.value!.phase
  if (phase === 'question') play('start')
  if (phase === 'reveal') play('reveal')
  if (phase === 'podium') play('fanfare')
})
watch(() => view.value?.players.length ?? 0, (n, before) => {
  if (view.value?.phase === 'lobby' && n > before) play('join')
})
watch(seconds, (s, before) => {
  if (view.value?.phase === 'question' && !paused.value && s !== before && s > 0 && s <= 5) play('tick')
})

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
  <div class="isolate flex-1 min-h-0 flex flex-col p-4 md:p-[3vh] gap-[2vh]">
    <HostReactions ref="reactions" />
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
        <UTooltip :text="muted ? 'Ton an' : 'Ton aus'">
          <UButton
            :icon="muted ? 'i-lucide-volume-x' : 'i-lucide-volume-2'"
            color="neutral"
            variant="ghost"
            :aria-label="muted ? 'Ton an' : 'Ton aus'"
            @click="muted = !muted"
          />
        </UTooltip>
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
      class="flex-1 min-h-0 overflow-y-auto flex flex-col items-center gap-8"
    >
      <div class="shrink-0 flex flex-col md:flex-row items-center gap-8 md:gap-16">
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
          class="shrink-0 size-56 md:size-64 bg-white rounded-xl shadow-lg overflow-hidden [&>svg]:size-full"
          v-html="qrSvg"
        />
        <!-- eslint-enable vue/no-v-html -->
      </div>

      <HostLobby
        :view="view"
        @kick="p => (toKick = p)"
        @teams="c => send({ t: 'teams', ...c })"
        @rename="(teamId, name) => send({ t: 'renameTeam', teamId, name })"
        @move="(playerId, teamId) => send({ t: 'moveTeam', playerId, teamId })"
      />
    </main>

    <!-- Question & reveal -->
    <main
      v-else-if="(view.phase === 'question' || view.phase === 'reveal') && view.question"
      class="flex-1 min-h-0 overflow-y-auto flex flex-col gap-[2vh] max-w-7xl w-full mx-auto"
    >
      <div class="flex items-center gap-4 text-[clamp(1rem,1.6vw,1.5rem)] text-muted">
        <span>Frage {{ view.question.index + 1 }} / {{ view.question.total }}</span>
        <template v-if="view.phase === 'question'">
          <span class="ml-auto">{{ answeredCount }} / {{ connectedCount }} Antworten</span>
          <span
            class="grid place-items-center size-[clamp(3.5rem,6vw,5.5rem)] rounded-full text-[clamp(1.5rem,2.8vw,2.75rem)] font-bold tabular-nums"
            :class="seconds <= 5 && !paused ? 'bg-error text-white' : 'bg-primary text-inverted'"
          >
            <UIcon
              v-if="paused"
              name="i-lucide-pause"
              class="size-[0.9em]"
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
      <HostResultList
        v-if="view.phase === 'reveal' && showResults && view.results"
        :results="view.results"
      />
    </main>

    <!-- Scoreboard -->
    <main
      v-else-if="view.phase === 'scoreboard'"
      class="flex-1 min-h-0 overflow-y-auto flex flex-col items-center gap-[2vh] max-w-4xl w-full mx-auto"
    >
      <h1 class="text-[clamp(2rem,4vw,4rem)] font-bold text-highlighted">
        Rangliste
      </h1>
      <HostScoreboard :entries="view.teamMode ? teamRows(view.teams ?? []) : playerRows(view.leaderboard ?? [])" />
    </main>

    <!-- Podium / ended -->
    <main
      v-else
      class="flex-1 min-h-0 overflow-y-auto flex flex-col items-center gap-[3vh] w-full"
    >
      <h1 class="text-[clamp(2rem,4vw,4rem)] font-bold text-highlighted">
        {{ view.phase === 'podium' ? 'Siegertreppchen' : 'Spiel beendet' }}
      </h1>
      <HostConfetti v-if="view.phase === 'podium'" />
      <HostPodium :entries="view.teamMode ? teamRows(view.teams ?? []) : playerRows(view.leaderboard ?? [])" />
      <section
        v-if="view.teamMode && view.leaderboard?.length"
        class="w-full max-w-3xl flex flex-col items-center gap-2"
      >
        <h2 class="text-[clamp(1rem,1.6vw,1.5rem)] font-semibold text-muted">
          Beste Einzelspieler
        </h2>
        <ol class="w-full grid sm:grid-cols-3 gap-2 text-[clamp(0.9rem,1.5vw,1.4rem)]">
          <li
            v-for="e in view.leaderboard.slice(0, 3)"
            :key="e.id"
            class="flex justify-between gap-3 rounded-lg px-4 py-1.5 bg-elevated"
          >
            <span class="truncate">{{ e.rank }}. {{ e.avatar }} {{ e.nickname }}</span>
            <span class="tabular-nums text-muted">{{ e.score.toLocaleString('de-DE') }}</span>
          </li>
        </ol>
      </section>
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
      <!-- Only on click: the projector is visible to the whole class -->
      <UPopover v-if="view.phase === 'reveal' && awayNames.length">
        <UButton
          icon="i-lucide-app-window"
          color="warning"
          variant="soft"
          size="xl"
          :aria-label="`${awayNames.length} haben die Seite verlassen`"
        >
          {{ awayNames.length }}
        </UButton>
        <template #content>
          <div class="p-3 max-w-xs flex flex-col gap-2">
            <p class="text-sm text-muted">
              Haben während der Frage vor dem Antworten die Seite verlassen (App- oder Tab-Wechsel, auch Bildschirmsperre):
            </p>
            <p class="font-semibold">
              {{ awayNames.join(', ') }}
            </p>
          </div>
        </template>
      </UPopover>
      <UButton
        v-if="view.phase === 'reveal'"
        :icon="showResults ? 'i-lucide-eye-off' : 'i-lucide-users'"
        color="neutral"
        variant="outline"
        size="xl"
        @click="showResults = !showResults"
      >
        {{ showResults ? 'Ergebnisse ausblenden' : 'Wer hatte es richtig?' }}
      </UButton>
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
