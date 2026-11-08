<script setup lang="ts">
// Answer tiles are identified by shape AND color (color blindness), see PLAN.md
const props = defineProps<{ index: number, size?: 'sm' | 'md' | 'lg' }>()

const SHAPES = ['▲', '◆', '●', '■'] as const
const NAMES = ['Dreieck', 'Raute', 'Kreis', 'Quadrat'] as const

const i = computed(() => props.index % SHAPES.length)
</script>

<template>
  <span
    class="inline-grid place-items-center shrink-0 rounded-lg text-white leading-none select-none"
    :class="{
      'size-7 text-sm': size === 'sm' || !size,
      'size-10 text-xl': size === 'md',
      'size-14 text-3xl': size === 'lg',
    }"
    :style="{ backgroundColor: `var(--color-answer-${i + 1})` }"
    role="img"
    :aria-label="NAMES[i]"
  >{{ SHAPES[i] }}</span>
</template>
