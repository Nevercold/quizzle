<script setup lang="ts">
// Avatar emoji of a player or color dot of a team, in front of a name.
defineProps<{ avatar?: string, color?: string }>()
</script>

<template>
  <span
    v-if="avatar"
    class="shrink-0 leading-none"
    aria-hidden="true"
  >{{ avatar }}</span>
  <span
    v-else-if="color"
    class="shrink-0 inline-block size-[0.8em] rounded-full"
    :style="{ backgroundColor: color }"
    aria-hidden="true"
  />
</template>
