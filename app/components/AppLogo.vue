<script setup lang="ts">
defineProps<{ size?: 'sm' | 'lg' }>()
</script>

<template>
  <span
    class="inline-flex items-center gap-2 font-bold tracking-tight"
    :class="size === 'lg' ? 'text-4xl' : 'text-xl'"
  >
    <span
      class="grid place-items-center rounded-xl bg-primary text-inverted rotate-[-6deg] shadow-sm"
      :class="size === 'lg' ? 'size-12 text-2xl' : 'size-8 text-base'"
    >?</span>
    Quizzle
  </span>
</template>
