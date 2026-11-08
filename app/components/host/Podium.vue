<script setup lang="ts">
import type { RankRow } from '~/utils/rank'

// Final podium (players or teams): places 2–1–3 as steps, everyone else below.
const props = defineProps<{ entries: RankRow[] }>()

const steps = computed(() => {
  const [first, second, third] = props.entries
  return [
    { entry: second, height: 'h-[18vh]', medal: '🥈' },
    { entry: first, height: 'h-[26vh]', medal: '🥇' },
    { entry: third, height: 'h-[12vh]', medal: '🥉' },
  ].filter(s => s.entry)
})
const rest = computed(() => props.entries.slice(3, 13))
</script>

<template>
  <div class="w-full flex flex-col items-center gap-[3vh]">
    <div class="w-full max-w-4xl grid grid-cols-3 items-end gap-[2vw]">
      <div
        v-for="(s, i) in steps"
        :key="s.entry!.id"
        class="podium-step flex flex-col items-center gap-2"
        :style="{ animationDelay: `${[400, 900, 0][i]}ms` }"
      >
        <span class="text-[clamp(2rem,4vw,4rem)]">{{ s.medal }}</span>
        <span class="text-[clamp(1.1rem,2.2vw,2.25rem)] font-bold text-highlighted text-center max-w-full flex items-center gap-2 min-w-0">
          <RankBadge
            :avatar="s.entry!.avatar"
            :color="s.entry!.color"
          />
          <span class="truncate">{{ s.entry!.name }}</span>
        </span>
        <span class="text-[clamp(0.9rem,1.6vw,1.5rem)] text-muted tabular-nums">{{ s.entry!.score.toLocaleString('de-DE') }} Punkte</span>
        <div
          class="w-full rounded-t-2xl grid place-items-start justify-center pt-3 text-[clamp(2rem,4vw,4rem)] font-extrabold"
          :class="[s.height, s.entry!.color ? 'text-white' : s.entry!.rank === 1 ? 'bg-primary text-inverted' : 'bg-primary/70 text-inverted']"
          :style="s.entry!.color ? { backgroundColor: s.entry!.color } : undefined"
        >
          {{ s.entry!.rank }}
        </div>
      </div>
    </div>

    <ol
      v-if="rest.length"
      class="w-full max-w-3xl grid sm:grid-cols-2 gap-x-6 gap-y-1 text-[clamp(0.9rem,1.5vw,1.4rem)]"
    >
      <li
        v-for="e in rest"
        :key="e.id"
        class="flex justify-between gap-3 rounded-lg px-4 py-1.5 bg-elevated"
      >
        <span class="truncate">{{ e.rank }}. {{ e.avatar ?? '' }} {{ e.name }}</span>
        <span class="tabular-nums text-muted">{{ e.score.toLocaleString('de-DE') }}</span>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.podium-step {
  animation: rise 0.7s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes rise {
  from {
    opacity: 0;
    transform: translateY(3rem);
  }
}
@media (prefers-reduced-motion: reduce) {
  .podium-step {
    animation: none;
  }
}
</style>
