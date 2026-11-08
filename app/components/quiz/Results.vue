<script setup lang="ts">
import type { GameSummaryQuestion, RoundResult } from '#shared/utils/game'

// Results of played rounds (only the teacher's own, anonymous): which questions were hard for the class.
const props = defineProps<{ quizId: string, quiz: Quiz }>()

const open = ref(false)
const { data: rounds, status, refresh } = useFetch<RoundResult[]>(() => `/api/quizzes/${props.quizId}/sessions`, {
  immediate: false,
  server: false,
  default: () => [],
})
watch(open, (o) => {
  if (o) refresh()
})

const selectedId = ref<string>()
watch(rounds, (r) => {
  if (!r.some(x => x.id === selectedId.value)) selectedId.value = r[0]?.id
})
const round = computed(() => rounds.value.find(r => r.id === selectedId.value))

const fmtDate = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })
const pct = (x: number) => `${Math.round(x * 100)} %`
const roundItems = computed(() => rounds.value.map(r => ({ label: `${fmtDate(r.startedAt)} · ${r.playerCount} Pers.`, value: r.id })))

const played = computed(() => round.value?.questions.filter(q => !q.skipped && q.answered > 0) ?? [])
const overall = computed(() => played.value.length ? played.value.reduce((s, q) => s + q.avgShare, 0) / played.value.length : 0)
/** The three weakest questions below 70 % – worth repeating */
const weakest = computed(() => [...played.value].filter(q => q.avgShare < 0.7).sort((a, b) => a.avgShare - b.avgShare).slice(0, 3))

function barColor(share: number) {
  return share >= 0.7 ? 'bg-success' : share >= 0.4 ? 'bg-warning' : 'bg-error'
}

/** Answer distribution with texts from the current quiz (if the question still exists) */
function distribution(s: GameSummaryQuestion) {
  if (!s.counts) return []
  const q = props.quiz.questions.find(x => x.id === s.questionId)
  if (q?.type === 'truefalse') {
    return [
      { label: 'Wahr', count: s.counts.true ?? 0, correct: q.correct },
      { label: 'Falsch', count: s.counts.false ?? 0, correct: !q.correct },
    ]
  }
  if (q?.type === 'single' || q?.type === 'multiple') {
    return q.options.map(o => ({ label: o.text, count: s.counts?.[o.id!] ?? 0, correct: o.isCorrect }))
  }
  return []
}
</script>

<template>
  <USlideover
    v-model:open="open"
    title="Auswertung"
    description="Anonyme Ergebnisse deiner gespielten Runden"
    :ui="{ content: 'max-w-2xl' }"
  >
    <UButton
      icon="i-lucide-chart-column"
      color="neutral"
      variant="outline"
    >
      <span class="hidden sm:inline">Auswertung</span>
    </UButton>

    <template #body>
      <div
        v-if="status === 'pending' && !rounds.length"
        class="flex justify-center py-10 text-muted"
      >
        <UIcon
          name="i-lucide-loader-circle"
          class="size-8 animate-spin"
        />
      </div>

      <UEmpty
        v-else-if="!rounds.length"
        icon="i-lucide-chart-column"
        title="Noch keine Ergebnisse"
        description="Sobald du dieses Quiz spielst, erscheint hier, welche Fragen der Klasse schwer gefallen sind."
      />

      <div
        v-else-if="round"
        class="flex flex-col gap-6"
      >
        <USelect
          v-model="selectedId"
          :items="roundItems"
          class="w-full sm:w-80"
          aria-label="Runde"
        />

        <div class="grid grid-cols-2 gap-3">
          <div class="rounded-lg bg-elevated p-4">
            <p class="text-sm text-muted">
              Ø richtig
            </p>
            <p class="text-2xl font-bold tabular-nums">
              {{ pct(overall) }}
            </p>
          </div>
          <div class="rounded-lg bg-elevated p-4">
            <p class="text-sm text-muted">
              Teilnehmende
            </p>
            <p class="text-2xl font-bold tabular-nums">
              {{ round.playerCount }}
            </p>
          </div>
        </div>

        <UAlert
          v-if="weakest.length"
          icon="i-lucide-repeat"
          color="warning"
          variant="subtle"
          title="Lohnt sich zu wiederholen"
        >
          <template #description>
            <ul class="list-disc pl-4">
              <li
                v-for="q in weakest"
                :key="q.index"
              >
                Frage {{ q.index + 1 }}: {{ q.text }} ({{ pct(q.avgShare) }})
              </li>
            </ul>
          </template>
        </UAlert>

        <ol class="flex flex-col gap-4">
          <li
            v-for="q in round.questions"
            :key="q.index"
            class="flex flex-col gap-2 border-b border-default pb-4 last:border-0"
          >
            <div class="flex items-start gap-2">
              <UIcon
                :name="QUESTION_TYPE_ICONS[q.type]"
                class="size-4 mt-1 shrink-0 text-muted"
              />
              <p class="flex-1 font-medium">
                {{ q.index + 1 }}. {{ q.text }}
              </p>
              <UBadge
                v-if="q.skipped"
                color="neutral"
                variant="subtle"
              >
                Übersprungen
              </UBadge>
            </div>
            <template v-if="!q.skipped">
              <div class="flex items-center gap-3">
                <div class="flex-1 h-2.5 rounded-full bg-elevated overflow-hidden">
                  <div
                    class="h-full rounded-full"
                    :class="barColor(q.avgShare)"
                    :style="{ width: pct(q.avgShare) }"
                  />
                </div>
                <span class="w-12 text-right text-sm font-semibold tabular-nums">{{ pct(q.avgShare) }}</span>
              </div>
              <p class="text-xs text-muted">
                {{ q.answered }} von {{ round.playerCount }} haben geantwortet · {{ pct(q.fullyCorrect) }} komplett richtig
              </p>
              <ul
                v-if="distribution(q).length"
                class="flex flex-col gap-1 text-sm"
              >
                <li
                  v-for="(d, i) in distribution(q)"
                  :key="i"
                  class="flex items-center gap-2"
                >
                  <UIcon
                    :name="d.correct ? 'i-lucide-check' : 'i-lucide-x'"
                    class="size-4 shrink-0"
                    :class="d.correct ? 'text-success' : 'text-muted'"
                  />
                  <span class="flex-1 truncate">{{ d.label }}</span>
                  <span class="tabular-nums text-muted">{{ d.count }}</span>
                </li>
              </ul>
            </template>
          </li>
        </ol>
      </div>
    </template>
  </USlideover>
</template>
