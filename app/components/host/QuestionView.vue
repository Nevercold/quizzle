<script setup lang="ts">
import type { Distribution, PublicQuestion, Solution } from '#shared/utils/game'

// Question on the projector. With `solution` + `distribution` it shows the reveal.
const props = defineProps<{ question: PublicQuestion, solution?: Solution, distribution?: Distribution }>()

const options = computed(() => props.question.options ?? [])
const revealed = computed(() => !!props.solution)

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

const estimateStats = computed(() => {
  const values = props.distribution?.values ?? []
  const s = props.solution?.estimate
  if (!s) return null
  return {
    ...s,
    withinTolerance: values.filter(v => Math.abs(v - s.correct) <= s.tolerance).length,
    median: values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] : null,
  }
})
</script>

<template>
  <div class="flex flex-col gap-6 w-full">
    <h1 class="text-3xl md:text-5xl font-bold leading-tight text-highlighted text-balance">
      {{ question.text }}
    </h1>

    <div
      v-if="question.code || question.imageId"
      class="flex flex-col lg:flex-row gap-6 items-start"
    >
      <pre
        v-if="question.code"
        class="flex-1 min-w-0 font-mono text-xl md:text-2xl bg-inverted text-inverted rounded-2xl p-6 overflow-x-auto"
      >{{ question.code }}</pre>
      <img
        v-if="question.imageId"
        :src="imageUrl(question.imageId, 1600)"
        alt=""
        class="rounded-2xl max-h-[40vh] object-contain"
        :class="question.code ? 'lg:max-w-[45%]' : 'mx-auto'"
      >
    </div>

    <!-- Choice: tiles with shape, color, and after reveal: correct mark + count -->
    <div
      v-if="question.type === 'single' || question.type === 'multiple'"
      class="grid grid-cols-1 md:grid-cols-2 gap-4"
    >
      <div
        v-for="(o, i) in options"
        :key="o.id"
        class="relative overflow-hidden flex items-center gap-4 rounded-2xl p-5 text-white text-2xl md:text-3xl font-semibold transition-opacity"
        :class="{ 'opacity-35': revealed && !isCorrect(o.id) }"
        :style="{ backgroundColor: `var(--color-answer-${(i % 4) + 1})` }"
      >
        <!-- result bar -->
        <div
          v-if="revealed"
          class="absolute inset-y-0 left-0 bg-black/15 transition-[width] duration-700"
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
            class="size-9"
          />
        </span>
      </div>
    </div>

    <!-- True/false -->
    <div
      v-else-if="question.type === 'truefalse'"
      class="grid grid-cols-2 gap-4"
    >
      <div
        v-for="value in [true, false]"
        :key="String(value)"
        class="flex items-center justify-center gap-4 rounded-2xl p-8 text-white text-4xl font-bold transition-opacity"
        :class="[value ? 'bg-success' : 'bg-error', { 'opacity-35': revealed && solution?.correct !== value }]"
      >
        <UIcon
          :name="value ? 'i-lucide-check' : 'i-lucide-x'"
          class="size-12"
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
      class="flex flex-col gap-3"
    >
      <template v-if="revealed">
        <li
          v-for="(item, i) in orderSolution"
          :key="item.id"
          class="flex items-center gap-4 rounded-2xl bg-elevated p-4 text-2xl md:text-3xl"
        >
          <span class="grid place-items-center size-12 shrink-0 rounded-full bg-primary text-inverted font-bold">{{ i + 1 }}</span>
          <span class="flex-1 font-semibold">{{ item.text }}</span>
          <span class="text-muted text-xl tabular-nums">{{ Math.round(item.correctShare * 100) }} % richtig</span>
        </li>
      </template>
      <template v-else>
        <li
          v-for="o in options"
          :key="o.id"
          class="rounded-2xl bg-elevated p-4 text-2xl md:text-3xl font-semibold"
        >
          {{ o.text }}
        </li>
      </template>
    </ol>

    <!-- Estimate -->
    <div
      v-else-if="question.type === 'estimate' && question.estimate"
      class="text-center text-2xl text-muted"
    >
      <template v-if="estimateStats">
        <p class="text-6xl font-bold text-highlighted tabular-nums">
          {{ estimateStats.correct.toLocaleString('de-DE') }}
        </p>
        <p class="mt-2">
          {{ estimateStats.withinTolerance }} von {{ distribution?.answered ?? 0 }} lagen
          <template v-if="estimateStats.tolerance">
            im Bereich ± {{ estimateStats.tolerance.toLocaleString('de-DE') }}
          </template>
          <template v-else>
            genau richtig
          </template>
          <template v-if="estimateStats.median !== null">
            · Median der Schätzungen: {{ estimateStats.median?.toLocaleString('de-DE') }}
          </template>
        </p>
      </template>
      <p v-else>
        Schätze einen Wert zwischen {{ question.estimate.min.toLocaleString('de-DE') }} und {{ question.estimate.max.toLocaleString('de-DE') }}
      </p>
    </div>
  </div>
</template>
