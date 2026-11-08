<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Quizze · Quizzle' })
</script>

<template>
  <UDashboardPanel id="quizzes">
    <template #header>
      <UDashboardNavbar title="Quizze">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <UButton
            icon="i-lucide-plus"
            disabled
          >
            Neues Quiz
          </UButton>
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UEmpty
        icon="i-lucide-sparkles"
        title="Noch keine Quizze"
        description="Der Quiz-Editor kommt in Phase 2. Bis dahin: Kaffee holen ☕"
        class="mt-16"
      />
    </template>
  </UDashboardPanel>
</template>
