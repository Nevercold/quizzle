<script setup lang="ts">
useHead({ title: 'Anmelden · Quizzle' })

const route = useRoute()
const { loggedIn } = useUserSession()

if (loggedIn.value) await navigateTo('/quizzes')

const ERRORS: Record<OidcLoginErrorCode, string> = {
  claims: 'In deinem Konto fehlt eine gültige E-Mail-Adresse. Frag deinen Admin.',
  denied: 'Die Anmeldung wurde abgebrochen oder dein Konto hat keinen Zugriff auf Quizzle.',
  failed: 'Die Anmeldung hat nicht geklappt. Bitte versuch es noch einmal.',
  inactive: 'Dein Quizzle-Konto ist deaktiviert. Frag deinen Admin.',
  rate: 'Zu viele Versuche. Bitte kurz warten.',
  unverified: 'Zu deiner E-Mail-Adresse gibt es schon ein Quizzle-Konto. Die Adresse muss erst bestätigt werden, frag deinen Admin.',
}
const error = computed(() => {
  const code = route.query.error
  if (typeof code !== 'string') return null
  return ERRORS[code as OidcLoginErrorCode] ?? ERRORS.failed
})

// The server validates the redirect target
const loginUrl = computed(() => {
  const redirect = route.query.redirect
  return typeof redirect === 'string' ? `/auth/oidc?redirect=${encodeURIComponent(redirect)}` : '/auth/oidc'
})
</script>

<template>
  <div class="w-full max-w-sm flex flex-col items-center gap-8">
    <NuxtLink to="/">
      <AppLogo size="lg" />
    </NuxtLink>

    <UCard class="w-full shadow-xl">
      <template #header>
        <h1 class="text-lg font-semibold">
          Lehrer-Login
        </h1>
      </template>

      <div class="flex flex-col gap-4">
        <UAlert
          v-if="error"
          icon="i-lucide-triangle-alert"
          color="error"
          variant="subtle"
          :description="error"
        />
        <UButton
          :to="loginUrl"
          external
          icon="i-lucide-log-in"
          size="lg"
          block
        >
          Anmelden
        </UButton>
      </div>
    </UCard>

    <p class="text-xs text-muted text-center">
      Noch keinen Zugang? Frag deinen Admin.
    </p>
  </div>
</template>
