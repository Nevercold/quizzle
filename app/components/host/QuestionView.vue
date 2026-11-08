<script setup lang="ts">
import type { Distribution, PublicQuestion, Solution } from '#shared/utils/game'

// Question on the projector. With `solution` + `distribution` it shows the reveal.
// Sizes scale with the viewport (clamp) so long questions still fit on one screen.
const props = defineProps<{ question: PublicQuestion, solution?: Solution, distribution?: Distribution }>()

const options = computed(() => props.question.options ?? [])
const revealed = computed(() => !!props.solution)
const codeHtml = useCodeHighlight(() => props.question.code, () => props.question.codeLang)

function isCorrect(id: string) {
  return props.solution?.correctIds?.includes(id) ?? false
}
function count(key: string) {
  return props.distribution?.counts?.[key] ?? 0
}
function percent(n: number) {
  const total = props.distribution?.answered ?? 0
  return total ? Math.round((n / total) * 100) : 0
}

/** Ordering: items in the correct order with the share of players who placed them right. */
const orderSolution = computed(() => {
  const ids = props.solution?.orderIds
  if (!ids) return []
  const text = new Map(options.value.map(o => [o.id, o.text]))
  return ids.map((id, i) => ({ id, text: text.get(id) ?? '', correctShare: props.distribution?.positionCorrect?.[i] ?? 0 }))
})

const withinTolerance = computed(() => {
  const s = props.solution?.estimate
  return s ? (props.distribution?.values ?? []).filter(v => Math.abs(v - s.correct) <= s.tolerance).length : 0
})
</script>

<template>
  <div class="flex flex-col gap-[2vh] w-full min-h-0">
    <h1 class="text-[clamp(1.5rem,3.4vw,3.5rem)] font-bold leading-tight text-highlighted text-balance">
      {{ question.text }}
    </h1>

    <div
      v-if="question.code || question.imageId"
      class="flex flex-col lg:flex-row gap-[2vw] items-start min-h-0"
    >
      <!-- Shiki output is generated from escaped code, no user HTML -->
      <!-- eslint-disable vue/no-v-html -->
      <div
        v-if="question.code && codeHtml"
        class="code-block flex-1 min-w-0 max-h-[38vh] overflow-auto rounded-2xl"
        v-html="codeHtml"
      />
      <!-- eslint-enable vue/no-v-html -->
      <pre
        v-else-if="question.code"
        class="code-block flex-1 min-w-0 max-h-[38vh] overflow-auto rounded-2xl bg-[#24292e] text-white"
      >{{ question.code }}</pre>
      <img
        v-if="question.imageId"
        :src="imageUrl(question.imageId, 1600)"
        alt=""
        class="rounded-2xl max-h-[38vh] object-contain"
        :class="question.code ? 'lg:max-w-[45%]' : 'mx-auto'"
      >
    </div>

    <!-- Choice: tiles with shape, color, and after reveal: correct mark + count + bar -->
    <div
      v-if="question.type === 'single' || question.type === 'multiple'"
      class="grid grid-cols-1 md:grid-cols-2 gap-[1.5vh]"
    >
      <div
        v-for="(o, i) in options"
        :key="o.id"
        class="relative overflow-hidden flex items-center gap-4 rounded-2xl p-[1.8vh] text-white text-[clamp(1.1rem,2.2vw,2.25rem)] font-semibold transition-opacity duration-500"
        :class="{ 'opacity-35': revealed && !isCorrect(o.id) }"
        :style="{ backgroundColor: `var(--color-answer-${(i % 4) + 1})` }"
      >
        <div
          v-if="revealed"
          class="absolute inset-y-0 left-0 bg-black/20 transition-[width] duration-1000 ease-out"
          :style="{ width: `${percent(count(o.id))}%` }"
        />
        <AnswerShape
          :index="i"
          size="lg"
          class="relative bg-black/15"
        />
        <span class="relative flex-1">{{ o.text }}</span>
        <span
          v-if="revealed"
          class="relative flex items-center gap-2 tabular-nums"
        >
          {{ count(o.id) }}
          <UIcon
            v-if="isCorrect(o.id)"
            name="i-lucide-circle-check"
            class="size-[1.2em]"
          />
        </span>
      </div>
    </div>

    <!-- True/false -->
    <div
      v-else-if="question.type === 'truefalse'"
      class="grid grid-cols-2 gap-[2vw]"
    >
      <div
        v-for="value in [true, false]"
        :key="String(value)"
        class="flex items-center justify-center gap-4 rounded-2xl p-[3vh] text-white text-[clamp(1.5rem,3vw,3rem)] font-bold transition-opacity duration-500"
        :class="[value ? 'bg-[var(--color-answer-4)]' : 'bg-[var(--color-answer-1)]', { 'opacity-35': revealed && solution?.correct !== value }]"
      >
        <UIcon
          :name="value ? 'i-lucide-check' : 'i-lucide-x'"
          class="size-[1.2em]"
        />
        {{ value ? 'Wahr' : 'Falsch' }}
        <span
          v-if="revealed"
          class="tabular-nums"
        >({{ count(String(value)) }})</span>
      </div>
    </div>

    <!-- Ordering -->
    <ol
      v-else-if="question.type === 'order'"
      class="flex flex-col gap-[1.2vh]"
    >
      <template v-if="revealed">
        <li
          v-for="(item, i) in orderSolution"
          :key="item.id"
          class="relative overflow-hidden flex items-center gap-4 rounded-2xl bg-elevated p-[1.5vh] text-[clamp(1.1rem,2.2vw,2.25rem)]"
        >
          <div
            class="absolute inset-y-0 left-0 bg-success/20 transition-[width] duration-1000 ease-out"
            :style="{ width: `${Math.round(item.correctShare * 100)}%` }"
          />
          <span class="relative grid place-items-center size-[1.8em] shrink-0 rounded-full bg-primary text-inverted font-bold">{{ i + 1 }}</span>
          <span class="relative flex-1 font-semibold">{{ item.text }}</span>
          <span class="relative text-muted text-[0.7em] tabular-nums">{{ Math.round(item.correctShare * 100) }} % richtig</span>
        </li>
      </template>
      <template v-else>
        <li
          v-for="o in options"
          :key="o.id"
          class="rounded-2xl bg-elevated p-[1.5vh] text-[clamp(1.1rem,2.2vw,2.25rem)] font-semibold"
        >
          {{ o.text }}
        </li>
      </template>
    </ol>

    <!-- Estimate -->
    <div
      v-else-if="question.type === 'estimate' && question.estimate"
      class="text-center text-[clamp(1rem,1.8vw,1.75rem)] text-muted"
    >
      <template v-if="solution?.estimate">
        <HostEstimateChart
          :values="distribution?.values ?? []"
          :min="question.estimate.min"
          :max="question.estimate.max"
          :correct="solution.estimate.correct"
          :tolerance="solution.estimate.tolerance"
        />
        <p class="mt-4">
          {{ withinTolerance }} von {{ distribution?.answered ?? 0 }}
          <template v-if="solution.estimate.tolerance">
            lagen im Bereich ± {{ solution.estimate.tolerance.toLocaleString('de-DE') }}
          </template>
          <template v-else>
            lagen genau richtig
          </template>
        </p>
      </template>
      <p v-else>
        Schätze einen Wert zwischen {{ question.estimate.min.toLocaleString('de-DE') }} und {{ question.estimate.max.toLocaleString('de-DE') }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.code-block,
.code-block :deep(pre) {
  font-family: var(--font-mono);
  font-size: clamp(0.9rem, 1.6vw, 1.6rem);
  line-height: 1.5;
}
.code-block :deep(pre),
pre.code-block {
  padding: 1.5rem;
  margin: 0;
}
</style>
