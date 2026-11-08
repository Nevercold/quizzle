<script setup lang="ts">
// Student entry: 1) PIN (or ?pin= from the QR code), 2) nickname → /play/:pin
const route = useRoute()
const toast = useToast()

const pinDigits = ref<(number | undefined)[]>([])
const pin = computed(() => pinDigits.value.join(''))
const quizTitle = ref<string | null>(null)
const nickname = ref('')
const checking = ref(false)

async function checkPin(value: string) {
  if (!/^\d{6}$/.test(value)) return
  checking.value = true
  try {
    const res = await $fetch<{ quizTitle: string }>(`/api/play/${value}`)
    quizTitle.value = res.quizTitle
    // A token from an earlier visit means: rejoin directly
    if (localStorage.getItem(`quizzle:token:${value}`)) await navigateTo(`/play/${value}`)
  }
  catch (err) {
    toast.add({ title: errorMessage(err, 'Kein Spiel mit dieser PIN gefunden.'), color: 'error' })
    pinDigits.value = []
  }
  finally {
    checking.value = false
  }
}

const nicknameError = computed(() => {
  const r = nicknameSchema.safeParse(nickname.value)
  return nickname.value && !r.success ? r.error.issues[0]?.message : undefined
})

async function join() {
  if (!nicknameSchema.safeParse(nickname.value).success) return
  sessionStorage.setItem(`quizzle:nickname:${pin.value}`, nickname.value.trim())
  await navigateTo(`/play/${pin.value}`)
}

function reset() {
  quizTitle.value = null
  pinDigits.value = []
}

onMounted(() => {
  const fromQr = typeof route.query.pin === 'string' ? route.query.pin : ''
  if (/^\d{6}$/.test(fromQr)) {
    pinDigits.value = fromQr.split('').map(Number)
    checkPin(fromQr)
  }
})
</script>

<template>
  <div class="w-full max-w-sm flex flex-col items-center gap-8">
    <AppLogo size="lg" />

    <UCard
      class="w-full shadow-xl"
      :ui="{ body: 'p-6 sm:p-6' }"
    >
      <!-- Step 1: PIN -->
      <div
        v-if="!quizTitle"
        class="flex flex-col items-center gap-4"
      >
        <p class="text-sm text-muted">
          Spiel-PIN vom Beamer
        </p>
        <UPinInput
          v-model="pinDigits"
          :length="6"
          :separator="3"
          type="number"
          size="xl"
          autofocus
          :disabled="checking"
          @complete="checkPin(pin)"
        />
        <UButton
          size="xl"
          block
          :loading="checking"
          :disabled="pin.length !== 6"
          @click="checkPin(pin)"
        >
          Weiter
        </UButton>
      </div>

      <!-- Step 2: nickname -->
      <form
        v-else
        class="flex flex-col gap-4"
        @submit.prevent="join"
      >
        <div class="text-center">
          <p class="text-xs text-muted uppercase tracking-wide">
            Du spielst mit bei
          </p>
          <p class="font-semibold text-lg text-highlighted">
            {{ quizTitle }}
          </p>
        </div>
        <UFormField
          label="Dein Name im Spiel"
          :error="nicknameError"
        >
          <UInput
            v-model="nickname"
            size="xl"
            :maxlength="NICKNAME_MAX"
            autocomplete="off"
            autofocus
            placeholder="z. B. Kim"
            class="w-full"
          />
        </UFormField>
        <UButton
          type="submit"
          size="xl"
          block
          :disabled="!nickname.trim() || !!nicknameError"
        >
          Los geht's 🚀
        </UButton>
        <UButton
          variant="link"
          color="neutral"
          size="sm"
          class="self-center"
          @click="reset"
        >
          Andere PIN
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
