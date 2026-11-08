<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Quizze · Quizzle' })

const route = useRoute()
const router = useRouter()
const toast = useToast()

// "Show all" lives in the URL so it survives reloads and back navigation
const showAll = computed({
  get: () => route.query.alle === '1',
  set: v => router.replace({ query: { ...route.query, alle: v ? '1' : undefined } }),
})
const scope = computed(() => (showAll.value ? 'all' : 'mine'))

const { data: quizzes, refresh, status } = await useFetch('/api/quizzes', {
  query: { scope },
  default: () => [],
})
type Row = NonNullable<typeof quizzes.value>[number]

const search = ref('')
const filtered = computed(() => {
  const term = search.value.trim().toLowerCase()
  if (!term) return quizzes.value
  return quizzes.value.filter(q =>
    q.title.toLowerCase().includes(term)
    || q.description?.toLowerCase().includes(term)
    || q.tags.some(t => t.toLowerCase().includes(term))
    || (showAll.value && q.authorName.toLowerCase().includes(term)),
  )
})

const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' })
const { startGame, starting } = useStartGame()

// --- create / import ---
const creating = ref(false)
async function createQuiz() {
  creating.value = true
  try {
    const res = await $fetch<{ id: string }>('/api/quizzes', { method: 'POST', body: { title: 'Neues Quiz' } })
    await navigateTo(`/quizzes/${res.id}`)
  }
  catch (err) {
    toast.add({ title: errorMessage(err), color: 'error' })
  }
  finally {
    creating.value = false
  }
}

const importInput = useTemplateRef<HTMLInputElement>('importInput')
const importing = ref(false)
async function onImportFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  ;(event.target as HTMLInputElement).value = ''
  if (!file) return

  importing.value = true
  try {
    let body: Record<string, unknown>
    try {
      body = JSON.parse(await file.text())
    }
    catch {
      throw { data: { message: 'Die Datei ist kein gültiges JSON.' } }
    }
    const res = await $fetch<{ id: string }>('/api/quizzes/import', { method: 'POST', body })
    toast.add({ title: 'Quiz importiert', color: 'success', icon: 'i-lucide-file-up' })
    await navigateTo(`/quizzes/${res.id}`)
  }
  catch (err) {
    toast.add({ title: errorMessage(err, 'Import fehlgeschlagen'), color: 'error' })
  }
  finally {
    importing.value = false
  }
}

// --- row actions ---
async function duplicate(row: Row) {
  try {
    const res = await $fetch<{ id: string }>(`/api/quizzes/${row.id}/duplicate`, { method: 'POST' })
    toast.add({ title: 'Quiz dupliziert', color: 'success', icon: 'i-lucide-copy' })
    await navigateTo(`/quizzes/${res.id}`)
  }
  catch (err) {
    toast.add({ title: errorMessage(err), color: 'error' })
  }
}

const toDelete = ref<Row | null>(null)
const deleting = ref(false)
async function confirmDelete() {
  if (!toDelete.value) return
  deleting.value = true
  try {
    await $fetch(`/api/quizzes/${toDelete.value.id}`, { method: 'DELETE' })
    toast.add({ title: 'Quiz gelöscht', color: 'success' })
    toDelete.value = null
    await refresh()
  }
  catch (err) {
    toast.add({ title: errorMessage(err), color: 'error' })
  }
  finally {
    deleting.value = false
  }
}

function actions(row: Row): DropdownMenuItem[][] {
  return [
    [
      { label: row.isOwner ? 'Bearbeiten' : 'Ansehen', icon: row.isOwner ? 'i-lucide-pencil' : 'i-lucide-eye', to: `/quizzes/${row.id}` },
      { label: 'Duplizieren', icon: 'i-lucide-copy', onSelect: () => duplicate(row) },
      { label: 'Exportieren (JSON)', icon: 'i-lucide-file-down', to: `/api/quizzes/${row.id}/export`, external: true, download: '' },
    ],
    ...(row.isOwner ? [[{ label: 'Löschen', icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => (toDelete.value = row) }]] : []),
  ]
}
</script>

<template>
  <UDashboardPanel id="quizzes">
    <template #header>
      <UDashboardNavbar title="Quizze">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <input
            ref="importInput"
            type="file"
            accept="application/json,.json"
            class="hidden"
            @change="onImportFile"
          >
          <UButton
            icon="i-lucide-file-up"
            color="neutral"
            variant="outline"
            :loading="importing"
            @click="importInput?.click()"
          >
            <span class="hidden sm:inline">Importieren</span>
          </UButton>
          <UButton
            icon="i-lucide-plus"
            :loading="creating"
            @click="createQuiz"
          >
            Neues Quiz
          </UButton>
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UInput
            v-model="search"
            icon="i-lucide-search"
            placeholder="Suchen …"
            class="w-full sm:w-64"
          />
        </template>
        <template #right>
          <USwitch
            v-model="showAll"
            label="Alle Quizze anzeigen"
          />
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <UEmpty
        v-if="status !== 'pending' && !quizzes.length"
        icon="i-lucide-sparkles"
        :title="showAll ? 'Noch keine Quizze' : 'Du hast noch keine Quizze'"
        description="Leg dein erstes Quiz an oder importiere eine Quizzle-Datei."
        :actions="[{ label: 'Neues Quiz', icon: 'i-lucide-plus', onClick: createQuiz }]"
        class="mt-16"
      />
      <UEmpty
        v-else-if="quizzes.length && !filtered.length"
        icon="i-lucide-search-x"
        title="Nichts gefunden"
        :description="`Kein Quiz passt zu „${search}“.`"
        class="mt-16"
      />

      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <UCard
          v-for="quiz in filtered"
          :key="quiz.id"
          class="flex flex-col"
          :ui="{ body: 'flex-1 flex flex-col gap-3' }"
        >
          <div class="flex items-start gap-2">
            <NuxtLink
              :to="`/quizzes/${quiz.id}`"
              class="flex-1 min-w-0 font-semibold text-highlighted hover:text-primary line-clamp-2"
            >
              {{ quiz.title }}
            </NuxtLink>
            <UDropdownMenu
              :items="actions(quiz)"
              :content="{ align: 'end' }"
            >
              <UButton
                icon="i-lucide-ellipsis-vertical"
                color="neutral"
                variant="ghost"
                size="sm"
                aria-label="Aktionen"
              />
            </UDropdownMenu>
          </div>

          <p
            v-if="quiz.description"
            class="text-sm text-muted line-clamp-2"
          >
            {{ quiz.description }}
          </p>

          <div class="flex flex-wrap gap-1">
            <UBadge
              v-if="quiz.status === 'draft'"
              :icon="quiz.createdVia === 'mcp' ? 'i-lucide-bot' : 'i-lucide-pencil-line'"
              color="warning"
              variant="subtle"
              size="sm"
            >
              Entwurf
            </UBadge>
            <UBadge
              v-for="tag in quiz.tags"
              :key="tag"
              color="neutral"
              variant="outline"
              size="sm"
            >
              {{ tag }}
            </UBadge>
          </div>

          <div class="mt-auto flex items-center justify-between gap-2 text-xs text-muted">
            <span>{{ quiz.questionCount }} {{ quiz.questionCount === 1 ? 'Frage' : 'Fragen' }}</span>
            <span class="truncate">
              <template v-if="!quiz.isOwner">{{ quiz.authorName }} · </template>{{ dateFormat.format(new Date(quiz.updatedAt)) }}
            </span>
          </div>
          <UButton
            v-if="quiz.status === 'ready' && quiz.questionCount > 0"
            icon="i-lucide-play"
            block
            :loading="starting === quiz.id"
            @click="startGame(quiz.id)"
          >
            Spielen
          </UButton>
        </UCard>
      </div>

      <UModal
        :open="!!toDelete"
        title="Quiz löschen?"
        :description="toDelete ? `„${toDelete.title}“ wird endgültig gelöscht.` : undefined"
        @update:open="(v: boolean) => { if (!v) toDelete = null }"
      >
        <template #footer>
          <div class="flex justify-end gap-2 w-full">
            <UButton
              color="neutral"
              variant="ghost"
              @click="toDelete = null"
            >
              Abbrechen
            </UButton>
            <UButton
              color="error"
              icon="i-lucide-trash-2"
              :loading="deleting"
              @click="confirmDelete"
            >
              Löschen
            </UButton>
          </div>
        </template>
      </UModal>
    </template>
  </UDashboardPanel>
</template>
