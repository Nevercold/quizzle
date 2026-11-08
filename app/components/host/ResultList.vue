<script setup lang="ts">
import type { HostView } from '#shared/utils/game'

// Projector: who got the current question right / partly / wrong / didn't answer (shown on demand only).
const props = defineProps<{ results: NonNullable<HostView['results']> }>()

const groups = computed(() => {
  const r = [...props.results].sort((a, b) => a.nickname.localeCompare(b.nickname, 'de', { numeric: true }))
  return [
    { key: 'right', label: 'Richtig', icon: 'i-lucide-check', class: 'bg-success/15 text-success', players: r.filter(p => p.share === 1) },
    { key: 'partly', label: 'Teilweise richtig', icon: 'i-lucide-check-check', class: 'bg-warning/15 text-warning', players: r.filter(p => p.share !== null && p.share > 0 && p.share < 1) },
    { key: 'wrong', label: 'Falsch', icon: 'i-lucide-x', class: 'bg-error/15 text-error', players: r.filter(p => p.share === 0) },
    { key: 'none', label: 'Keine Antwort', icon: 'i-lucide-clock', class: 'bg-elevated text-muted', players: r.filter(p => p.share === null) },
  ].filter(g => g.players.length)
})
</script>

<template>
  <div class="grid gap-[1.5vh] md:grid-cols-2">
    <section
      v-for="g in groups"
      :key="g.key"
      class="rounded-2xl p-4 flex flex-col gap-3"
      :class="g.class"
    >
      <h2 class="flex items-center gap-2 font-semibold text-[clamp(1rem,1.6vw,1.5rem)]">
        <UIcon
          :name="g.icon"
          class="size-[1.2em]"
        />
        {{ g.label }} ({{ g.players.length }})
      </h2>
      <ul class="flex flex-wrap gap-2">
        <li
          v-for="p in g.players"
          :key="p.id"
          class="px-3 py-1 rounded-full bg-default text-highlighted font-medium text-[clamp(0.9rem,1.3vw,1.25rem)]"
        >
          {{ p.nickname }}
        </li>
      </ul>
    </section>
  </div>
</template>
