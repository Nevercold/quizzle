<script setup lang="ts">
import type { RankRow } from '~/utils/rank'

// Scoreboard on the projector (players or teams): starts in the order before the question, then slides into
// the new order (FLIP via TransitionGroup), with ↑/↓ and the points of the last question.
const props = defineProps<{ entries: RankRow[] }>()

const settled = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(() => props.entries, () => {
  settled.value = false
  clearTimeout(timer)
  timer = setTimeout(() => (settled.value = true), 700)
}, { immediate: true })
onBeforeUnmount(() => clearTimeout(timer))

const shown = computed(() => settled.value
  ? props.entries
  : [...props.entries].sort((a, b) => (a.previousRank ?? Infinity) - (b.previousRank ?? Infinity)))

function delta(e: RankRow) {
  return e.previousRank === undefined ? 0 : e.previousRank - e.rank
}
</script>

<template>
  <TransitionGroup
    tag="ol"
    name="rank"
    class="w-full flex flex-col gap-[1.2vh]"
  >
    <li
      v-for="e in shown"
      :key="e.id"
      class="flex items-center gap-4 rounded-2xl px-6 py-[1.4vh] text-[clamp(1.1rem,2.2vw,2.25rem)]"
      :class="e.rank === 1 && settled ? 'bg-primary text-inverted' : 'bg-elevated'"
    >
      <span class="w-[2.2em] font-bold tabular-nums">{{ settled ? e.rank : (e.previousRank ?? '–') }}.</span>
      <span class="flex-1 min-w-0 flex items-center gap-3">
        <RankBadge
          :avatar="e.avatar"
          :color="e.color"
        />
        <span class="font-semibold truncate">{{ e.name }}</span>
        <span
          v-if="e.detail"
          class="text-[0.6em] opacity-70 shrink-0"
        >{{ e.detail }}</span>
      </span>
      <span
        v-if="settled && delta(e) !== 0"
        class="flex items-center text-[0.75em] font-semibold"
        :class="delta(e) > 0 ? (e.rank === 1 ? 'text-inverted' : 'text-success') : 'text-error'"
      >
        <UIcon
          :name="delta(e) > 0 ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'"
          class="size-[1em]"
        />{{ Math.abs(delta(e)) }}
      </span>
      <span
        v-if="e.gained"
        class="text-[0.7em] tabular-nums opacity-70"
      >+{{ e.gained.toLocaleString('de-DE') }}</span>
      <span class="tabular-nums font-semibold w-[5em] text-right">{{ e.score.toLocaleString('de-DE') }}</span>
    </li>
  </TransitionGroup>
</template>

<style scoped>
.rank-move {
  transition: transform 0.8s cubic-bezier(0.22, 1, 0.36, 1);
}
@media (prefers-reduced-motion: reduce) {
  .rank-move {
    transition: none;
  }
}
</style>
