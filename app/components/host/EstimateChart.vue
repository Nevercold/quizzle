<script setup lang="ts">
// Histogram of all estimates on the projector, with the correct value and the tolerance band.
const props = defineProps<{
  values: number[]
  min: number
  max: number
  correct: number
  tolerance: number
}>()

const BINS = 20

const bins = computed(() => {
  const width = (props.max - props.min) / BINS
  const bins = Array.from({ length: BINS }, () => ({ count: 0, hits: 0 }))
  for (const v of props.values) {
    const bin = bins[Math.min(BINS - 1, Math.max(0, Math.floor((v - props.min) / width)))]!
    bin.count++
    // Same rule as scoring: within the tolerance band = full points
    if (Math.abs(v - props.correct) <= props.tolerance) bin.hits++
  }
  const top = Math.max(1, ...bins.map(b => b.count))
  return bins.map(b => ({ ...b, height: (b.count / top) * 100, hitShare: b.count ? (b.hits / b.count) * 100 : 0 }))
})

const position = (v: number) => `${((v - props.min) / (props.max - props.min)) * 100}%`
const fmt = (v: number) => v.toLocaleString('de-DE')
</script>

<template>
  <div class="w-full flex flex-col gap-2">
    <div class="relative h-[28vh] min-h-32 flex items-end gap-1 border-b-2 border-default">
      <div
        v-for="(b, i) in bins"
        :key="i"
        class="flex-1 rounded-t-md transition-[height] duration-700 relative flex flex-col justify-end"
        :class="b.count ? 'bg-primary/40' : ''"
        :style="{ height: `${b.height}%` }"
      >
        <!-- part of the bar that lies within the tolerance band -->
        <div
          v-if="b.hits"
          class="bg-success"
          :class="b.hits === b.count ? 'rounded-t-md' : ''"
          :style="{ height: `${b.hitShare}%` }"
        />
        <span
          v-if="b.count"
          class="absolute -top-7 inset-x-0 text-center text-lg font-semibold tabular-nums"
        >{{ b.count }}</span>
      </div>
      <!-- correct value -->
      <div
        class="absolute inset-y-0 w-1 -translate-x-1/2 bg-inverted"
        :style="{ left: position(correct) }"
      />
    </div>
    <div class="relative h-8 text-xl text-muted tabular-nums">
      <span class="absolute left-0">{{ fmt(min) }}</span>
      <span
        class="absolute -translate-x-1/2 font-bold text-highlighted"
        :style="{ left: position(correct) }"
      >{{ fmt(correct) }}</span>
      <span class="absolute right-0">{{ fmt(max) }}</span>
    </div>
  </div>
</template>
