<script setup lang="ts">
import type { DropdownMenuItem, NavigationMenuItem } from '@nuxt/ui'

const { user, clear } = useUserSession()

const links = computed<NavigationMenuItem[]>(() => [
  { label: 'Quizze', icon: 'i-lucide-list-checks', to: '/quizzes' },
  ...(user.value?.isAdmin ? [{ label: 'Benutzer', icon: 'i-lucide-users', to: '/admin/users' }] : []),
  { label: 'Einstellungen', icon: 'i-lucide-settings', to: '/settings' },
])

async function logout() {
  const { redirect } = await $fetch<{ redirect: string }>('/api/auth/logout', { method: 'POST' })
  await clear()
  // Usually the OpenID provider, which ends its own session and sends the browser back to /login
  await navigateTo(redirect, { external: true })
}

const userMenu: DropdownMenuItem[][] = [
  [{ label: 'Einstellungen', icon: 'i-lucide-settings', to: '/settings' }],
  [{ label: 'Abmelden', icon: 'i-lucide-log-out', onSelect: logout }],
]
</script>

<template>
  <UDashboardGroup>
    <UDashboardSidebar
      collapsible
      :ui="{ footer: 'border-t border-default' }"
    >
      <template #header="{ collapsed }">
        <NuxtLink
          to="/quizzes"
          class="px-1"
        >
          <AppLogo :icon-only="collapsed" />
        </NuxtLink>
      </template>

      <template #default="{ collapsed }">
        <UNavigationMenu
          :items="links"
          orientation="vertical"
          :collapsed="collapsed"
        />
      </template>

      <template #footer="{ collapsed }">
        <div class="flex w-full items-center gap-1">
          <UDropdownMenu
            :items="userMenu"
            :content="{ align: 'start' }"
            class="flex-1 min-w-0"
          >
            <UButton
              :label="collapsed ? undefined : user?.name"
              :avatar="{ src: user?.picture ?? undefined, alt: user?.name }"
              color="neutral"
              variant="ghost"
              block
              class="justify-start"
            />
          </UDropdownMenu>
          <UColorModeButton v-if="!collapsed" />
        </div>
      </template>
    </UDashboardSidebar>

    <slot />
  </UDashboardGroup>
</template>
