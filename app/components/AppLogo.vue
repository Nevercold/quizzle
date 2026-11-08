<script setup lang="ts">
// Same artwork as public/favicon.svg (kept inline: no extra request on slow Wi-Fi)
defineProps<{ size?: 'sm' | 'lg', iconOnly?: boolean }>()
</script>

<template>
  <span
    class="inline-flex items-center gap-2 font-bold tracking-tight"
    :class="size === 'lg' ? 'text-4xl' : 'text-xl'"
  >
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      class="shrink-0"
      :class="size === 'lg' ? 'size-14' : 'size-9'"
    >
      <rect
        x="7"
        y="7"
        width="50"
        height="50"
        rx="14"
        fill="var(--ui-primary)"
        transform="rotate(-6 32 32)"
      />
      <g transform="rotate(-6 32 32)">
        <path
          d="M24.5 25a7.5 7.5 0 1 1 11 6.6c-2.3 1.2-3.5 2.8-3.5 5.2v1.2"
          fill="none"
          stroke="#fff"
          stroke-width="6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <circle
          cx="32"
          cy="46"
          r="3.5"
          fill="#fff"
        />
      </g>
    </svg>
    <span v-if="!iconOnly">Quizzle</span>
  </span>
</template>
