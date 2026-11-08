<script setup lang="ts">
import type { Reaction } from '#shared/utils/game'

// Emoji reactions that float up on the projector. The cooldown mirrors the server's rate limit.
const props = defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{ react: [emoji: Reaction] }>()

const cooling = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

function react(emoji: Reaction) {
  if (cooling.value || props.disabled) return
  emit('react', emoji)
  cooling.value = true
  timer = setTimeout(() => (cooling.value = false), REACTION_INTERVAL_MS)
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div
    class="flex justify-center gap-1.5"
    role="group"
    aria-label="Reaktionen"
  >
    <button
      v-for="e in REACTIONS"
      :key="e"
      type="button"
      class="size-11 rounded-full bg-elevated text-2xl grid place-items-center transition active:scale-90 disabled:opacity-40"
      :disabled="disabled || cooling"
      :aria-label="`Reaktion ${e}`"
      @click="react(e)"
    >
      {{ e }}
    </button>
  </div>
</template>
