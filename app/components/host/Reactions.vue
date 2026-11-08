<script setup lang="ts">
// Emoji reactions from the players float up on the projector (anonymous, rate-limited on the server).
// Rendered behind the content (parent has `isolate`), so they never cover questions or rankings.
const MAX_VISIBLE = 40

const items = ref<{ id: number, emoji: string, left: number, duration: number, drift: number }[]>([])
let seq = 0

function add(emoji: string) {
  if (items.value.length >= MAX_VISIBLE) items.value.shift()
  items.value.push({
    id: seq++,
    emoji,
    left: 5 + Math.random() * 90,
    duration: 2.6 + Math.random() * 1.4,
    drift: (Math.random() - 0.5) * 8,
  })
}

function remove(id: number) {
  items.value = items.value.filter(i => i.id !== id)
}

defineExpose({ add })
</script>

<template>
  <div
    class="pointer-events-none fixed inset-0 overflow-hidden -z-10"
    aria-hidden="true"
  >
    <span
      v-for="i in items"
      :key="i.id"
      class="reaction absolute bottom-0 text-[clamp(2rem,4vw,3.5rem)]"
      :style="{ 'left': `${i.left}%`, 'animationDuration': `${i.duration}s`, '--drift': `${i.drift}vw` }"
      @animationend="remove(i.id)"
    >{{ i.emoji }}</span>
  </div>
</template>

<style scoped>
.reaction {
  animation: float-up linear forwards;
}
@keyframes float-up {
  0% {
    transform: translate(0, 0) scale(0.6);
    opacity: 0;
  }
  10% {
    transform: translate(0, -8vh) scale(1);
    opacity: 1;
  }
  80% {
    opacity: 1;
  }
  100% {
    transform: translate(var(--drift), -85vh) scale(1.1);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .reaction {
    animation-name: fade;
  }
  @keyframes fade {
    from {
      opacity: 1;
    }
    to {
      opacity: 0;
    }
  }
}
</style>
