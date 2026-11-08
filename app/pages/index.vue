<script setup lang="ts">
// Student entry point. Actually joining a game (WebSocket) comes in phase 4.
const pin = ref('')
const toast = useToast()

function join() {
  toast.add({ title: 'Live-Spiele kommen bald 🚀', description: 'Das Beitreten wird in Phase 4 freigeschaltet.', color: 'info' })
}
</script>

<template>
  <div class="w-full max-w-sm flex flex-col items-center gap-8">
    <AppLogo size="lg" />

    <UCard
      class="w-full shadow-xl"
      :ui="{ body: 'p-6 sm:p-6' }"
    >
      <form
        class="flex flex-col gap-4"
        @submit.prevent="join"
      >
        <label
          for="pin"
          class="text-center text-sm text-muted"
        >Spiel-PIN vom Beamer</label>
        <UInput
          id="pin"
          v-model="pin"
          inputmode="numeric"
          autocomplete="off"
          maxlength="6"
          placeholder="123456"
          size="xl"
          :ui="{ base: 'text-center text-3xl font-bold tracking-[0.3em] py-3' }"
        />
        <UButton
          type="submit"
          size="xl"
          block
          :disabled="pin.length !== 6"
        >
          Los geht's
        </UButton>
      </form>
    </UCard>

    <NuxtLink
      to="/login"
      class="text-sm text-muted hover:text-default"
    >
      Lehrer-Login
    </NuxtLink>
  </div>
</template>
