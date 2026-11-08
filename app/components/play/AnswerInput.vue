<script setup lang="ts">
import type { PublicQuestion } from '#shared/utils/game'
import type { Answer } from '#shared/utils/scoring'

// Answer input on the phone for every question type. Emits a complete answer once.
const props = defineProps<{ question: PublicQuestion, disabled?: boolean }>()
const emit = defineEmits<{ submit: [answer: Answer] }>()

const options = computed(() => props.question.options ?? [])

// Two tiles side by side leave ~90 px for text on a phone: long answers or long words ("unterscheidbares")
// get one tile per row instead
const LONG_TEXT = 40
const LONG_WORD = 13
const grid = computed(() => options.value.some(o => o.text.length > LONG_TEXT || o.text.split(/\s+/).some(w => w.length > LONG_WORD))
  ? 'grid grid-cols-1 gap-3'
  : 'grid grid-cols-1 min-[380px]:grid-cols-2 gap-3')

// multiple choice
const selected = ref<string[]>([])
function toggle(id: string) {
  selected.value = selected.value.includes(id) ? selected.value.filter(x => x !== id) : [...selected.value, id]
}

// ordering: tap items in the order you think is right
const order = ref<string[]>([])
function tapOrder(id: string) {
  if (order.value.includes(id)) order.value = order.value.filter(x => x !== id)
  else order.value = [...order.value, id]
}
const orderComplete = computed(() => order.value.length === options.value.length)

// estimate
const estimate = ref(0)
watch(() => props.question.index, () => {
  selected.value = []
  order.value = []
  const e = props.question.estimate
  estimate.value = e ? e.min + Math.round((e.max - e.min) / 2 / e.step) * e.step : 0
}, { immediate: true })

function nudge(direction: 1 | -1) {
  const e = props.question.estimate!
  estimate.value = Math.min(e.max, Math.max(e.min, +(estimate.value + direction * e.step).toFixed(6)))
}
</script>

<template>
  <!-- Single choice: tap = submit -->
  <div
    v-if="question.type === 'single'"
    :class="grid"
  >
    <button
      v-for="(o, i) in options"
      :key="o.id"
      type="button"
      :disabled="disabled"
      class="answer-tile"
      :style="{ backgroundColor: `var(--color-answer-${(i % 4) + 1})` }"
      @click="emit('submit', { type: 'single', id: o.id })"
    >
      <AnswerShape
        :index="i"
        size="sm"
        class="bg-black/15 shrink-0"
      />
      <span class="answer-text">{{ o.text }}</span>
    </button>
  </div>

  <!-- Multiple choice: toggle, then lock in -->
  <div
    v-else-if="question.type === 'multiple'"
    class="flex flex-col gap-3"
  >
    <p class="text-sm text-muted text-center">
      Mehrere Antworten möglich
    </p>
    <div :class="grid">
      <button
        v-for="(o, i) in options"
        :key="o.id"
        type="button"
        :disabled="disabled"
        class="answer-tile"
        :class="{ 'ring-4 ring-offset-2 ring-offset-default ring-highlighted': selected.includes(o.id), 'opacity-60': selected.length && !selected.includes(o.id) }"
        :style="{ backgroundColor: `var(--color-answer-${(i % 4) + 1})` }"
        :aria-pressed="selected.includes(o.id)"
        @click="toggle(o.id)"
      >
        <AnswerShape
          :index="i"
          size="sm"
          class="bg-black/15 shrink-0"
        />
        <span class="answer-text">{{ o.text }}</span>
        <UIcon
          v-if="selected.includes(o.id)"
          name="i-lucide-check"
          class="size-6 ml-auto shrink-0"
        />
      </button>
    </div>
    <UButton
      size="xl"
      block
      :disabled="disabled || !selected.length"
      @click="emit('submit', { type: 'multiple', ids: selected })"
    >
      Antwort einloggen
    </UButton>
  </div>

  <!-- True / false -->
  <div
    v-else-if="question.type === 'truefalse'"
    class="grid grid-cols-2 gap-3"
  >
    <button
      v-for="value in [true, false]"
      :key="String(value)"
      type="button"
      :disabled="disabled"
      class="answer-tile justify-center flex-col !min-h-36"
      :class="value ? 'bg-success' : 'bg-error'"
      @click="emit('submit', { type: 'truefalse', value })"
    >
      <UIcon
        :name="value ? 'i-lucide-check' : 'i-lucide-x'"
        class="size-12"
      />
      <span>{{ value ? 'Wahr' : 'Falsch' }}</span>
    </button>
  </div>

  <!-- Ordering: tap in sequence -->
  <div
    v-else-if="question.type === 'order'"
    class="flex flex-col gap-3"
  >
    <p class="text-sm text-muted text-center">
      Tippe die Elemente in der richtigen Reihenfolge an
    </p>
    <button
      v-for="o in options"
      :key="o.id"
      type="button"
      :disabled="disabled"
      class="answer-text flex items-center gap-3 rounded-xl border-2 p-4 text-left text-lg font-medium transition"
      :class="order.includes(o.id) ? 'border-primary bg-primary/10' : 'border-default bg-elevated'"
      @click="tapOrder(o.id)"
    >
      <span
        class="grid place-items-center size-9 shrink-0 rounded-full font-bold"
        :class="order.includes(o.id) ? 'bg-primary text-inverted' : 'bg-default text-muted border border-default'"
      >{{ order.includes(o.id) ? order.indexOf(o.id) + 1 : '' }}</span>
      {{ o.text }}
    </button>
    <div class="flex gap-2">
      <UButton
        color="neutral"
        variant="outline"
        size="xl"
        icon="i-lucide-rotate-ccw"
        :disabled="disabled || !order.length"
        aria-label="Zurücksetzen"
        @click="order = []"
      />
      <UButton
        size="xl"
        block
        class="flex-1"
        :disabled="disabled || !orderComplete"
        @click="emit('submit', { type: 'order', ids: order })"
      >
        Reihenfolge einloggen
      </UButton>
    </div>
  </div>

  <!-- Estimate -->
  <div
    v-else-if="question.type === 'estimate' && question.estimate"
    class="flex flex-col gap-5"
  >
    <div class="flex items-center justify-center gap-4">
      <UButton
        icon="i-lucide-minus"
        color="neutral"
        variant="outline"
        size="xl"
        aria-label="Weniger"
        :disabled="disabled"
        @click="nudge(-1)"
      />
      <span class="text-5xl font-bold tabular-nums min-w-32 text-center">{{ estimate.toLocaleString('de-DE') }}</span>
      <UButton
        icon="i-lucide-plus"
        color="neutral"
        variant="outline"
        size="xl"
        aria-label="Mehr"
        :disabled="disabled"
        @click="nudge(1)"
      />
    </div>
    <USlider
      v-model="estimate"
      :min="question.estimate.min"
      :max="question.estimate.max"
      :step="question.estimate.step"
      size="xl"
      :disabled="disabled"
    />
    <div class="flex justify-between text-xs text-muted tabular-nums">
      <span>{{ question.estimate.min.toLocaleString('de-DE') }}</span>
      <span>{{ question.estimate.max.toLocaleString('de-DE') }}</span>
    </div>
    <UButton
      size="xl"
      block
      :disabled="disabled"
      @click="emit('submit', { type: 'estimate', value: estimate })"
    >
      Schätzung einloggen
    </UButton>
  </div>
</template>

<style scoped>
.answer-tile {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  min-height: 5.5rem;
  padding: 0.875rem;
  border-radius: 1rem;
  color: white;
  font-size: 1.0625rem;
  line-height: 1.3;
  font-weight: 600;
  text-align: left;
  box-shadow: 0 4px 0 rgb(0 0 0 / 0.2);
  transition: transform 80ms, opacity 150ms;
}
/* Never overflow the tile: hyphenate (German, <html lang="de">), break as a last resort */
.answer-text {
  min-width: 0;
  hyphens: auto;
  overflow-wrap: anywhere;
}
.answer-tile:active:not(:disabled) {
  transform: translateY(2px);
  box-shadow: 0 2px 0 rgb(0 0 0 / 0.2);
}
.answer-tile:disabled {
  opacity: 0.5;
}
</style>
