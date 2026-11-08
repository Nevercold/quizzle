<script setup lang="ts">
import type { DropdownMenuItem, FormErrorEvent, FormSubmitEvent } from '@nuxt/ui'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })

const route = useRoute()
const toast = useToast()
const id = route.params.id as string

const { data, error } = await useFetch<QuizDetail>(`/api/quizzes/${id}`, { key: `quiz-${id}` })
if (error.value) throw createError({ statusCode: error.value.statusCode ?? 404, statusMessage: 'Quiz nicht gefunden', fatal: true })

useHead({ title: () => `${data.value?.quiz.title ?? 'Quiz'} · Quizzle` })

const readonly = computed(() => !data.value?.isOwner)
const state = ref<Quiz>(structuredClone(toRaw(data.value!.quiz)))
const saved = ref(JSON.stringify(state.value))
const dirty = computed(() => JSON.stringify(state.value) !== saved.value)
const selected = ref(0)
const saving = ref(false)

const { startGame, starting } = useStartGame()
const canPlay = computed(() => !dirty.value && state.value.status === 'ready' && state.value.questions.length > 0)

const current = computed({
  get: () => state.value.questions[selected.value],
  set: (q) => {
    if (q) state.value.questions[selected.value] = q
  },
})

const form = useTemplateRef('form')
const statusItems = [
  { label: 'Bereit', value: 'ready', icon: 'i-lucide-circle-check' },
  { label: 'Entwurf', value: 'draft', icon: 'i-lucide-pencil-line' },
]

// --- question list ---
const addItems: DropdownMenuItem[] = QUESTION_TYPES.map(type => ({
  label: QUESTION_TYPE_LABELS[type],
  icon: QUESTION_TYPE_ICONS[type],
  onSelect: () => {
    state.value.questions.push(newQuestion(type))
    selected.value = state.value.questions.length - 1
  },
}))

function moveQuestion(i: number, delta: -1 | 1) {
  const list = state.value.questions
  const j = i + delta
  if (j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j]!, list[i]!]
  if (selected.value === i) selected.value = j
}

function duplicateQuestion(i: number) {
  const copy = stripQuestionIds(structuredClone(toRaw(state.value.questions[i]!)))
  state.value.questions.splice(i + 1, 0, copy)
  selected.value = i + 1
}

function removeQuestion(i: number) {
  state.value.questions.splice(i, 1)
  selected.value = Math.max(0, Math.min(selected.value, state.value.questions.length - 1))
}

function questionActions(i: number): DropdownMenuItem[][] {
  return [
    [
      { label: 'Nach oben', icon: 'i-lucide-arrow-up', disabled: i === 0, onSelect: () => moveQuestion(i, -1) },
      { label: 'Nach unten', icon: 'i-lucide-arrow-down', disabled: i === state.value.questions.length - 1, onSelect: () => moveQuestion(i, 1) },
      { label: 'Duplizieren', icon: 'i-lucide-copy', onSelect: () => duplicateQuestion(i) },
    ],
    [{ label: 'Löschen', icon: 'i-lucide-trash-2', color: 'error', onSelect: () => removeQuestion(i) }],
  ]
}

function hasErrors(i: number) {
  return (form.value?.getErrors(new RegExp(`^questions\\.${i}\\.`)).length ?? 0) > 0
}

// --- save ---
async function onSubmit(event: FormSubmitEvent<Quiz>) {
  saving.value = true
  try {
    const res = await $fetch<{ quiz: Quiz }>(`/api/quizzes/${id}`, { method: 'PUT', body: event.data })
    state.value = res.quiz
    saved.value = JSON.stringify(res.quiz)
    toast.add({ title: 'Gespeichert', icon: 'i-lucide-check', color: 'success' })
  }
  catch (err) {
    toast.add({ title: errorMessage(err, 'Speichern fehlgeschlagen'), color: 'error' })
  }
  finally {
    saving.value = false
  }
}

function onError(event: FormErrorEvent) {
  const first = event.errors.map(e => e.name?.match(/^questions\.(\d+)\./)?.[1]).find(Boolean)
  if (first !== undefined) selected.value = Number(first)
  toast.add({ title: 'Bitte die markierten Felder prüfen', color: 'warning', icon: 'i-lucide-triangle-alert' })
}

defineShortcuts({
  meta_s: { usingInput: true, handler: () => !readonly.value && form.value?.submit() },
})

// --- leaving with unsaved changes ---
onBeforeRouteLeave(() => {
  if (dirty.value && !window.confirm('Ungespeicherte Änderungen verwerfen?')) return false
})
function onBeforeUnload(e: BeforeUnloadEvent) {
  if (dirty.value) e.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

// --- read-only: duplicate ---
const duplicating = ref(false)
async function duplicate() {
  duplicating.value = true
  try {
    const res = await $fetch<{ id: string }>(`/api/quizzes/${id}/duplicate`, { method: 'POST' })
    await navigateTo(`/quizzes/${res.id}`)
  }
  catch (err) {
    toast.add({ title: errorMessage(err), color: 'error' })
  }
  finally {
    duplicating.value = false
  }
}
</script>

<template>
  <UDashboardPanel
    id="quiz-editor"
    :ui="{ body: 'p-0 sm:p-0' }"
  >
    <template #header>
      <UDashboardNavbar :title="state.title || 'Quiz'">
        <template #leading>
          <UDashboardSidebarCollapse />
          <UButton
            icon="i-lucide-arrow-left"
            color="neutral"
            variant="ghost"
            to="/quizzes"
            aria-label="Zurück zur Übersicht"
          />
        </template>
        <template #right>
          <UBadge
            v-if="data?.createdVia === 'mcp'"
            icon="i-lucide-bot"
            color="info"
            variant="subtle"
            class="hidden sm:inline-flex"
          >
            KI-generiert
          </UBadge>
          <QuizResults
            :quiz-id="id"
            :quiz="state"
          />
          <template v-if="!readonly">
            <USelect
              v-model="state.status"
              :items="statusItems"
              class="w-32"
            />
            <UTooltip text="Speichern (⌘/Strg + S)">
              <UButton
                icon="i-lucide-save"
                :loading="saving"
                :disabled="!dirty"
                @click="form?.submit()"
              >
                <span class="hidden sm:inline">Speichern</span>
              </UButton>
            </UTooltip>
          </template>
          <UButton
            v-else
            icon="i-lucide-copy"
            :loading="duplicating"
            @click="duplicate"
          >
            Duplizieren
          </UButton>
          <UTooltip
            :text="canPlay ? 'Live-Spiel starten' : 'Nur gespeicherte Quizze mit Status „Bereit“ können gespielt werden'"
          >
            <UButton
              icon="i-lucide-play"
              color="success"
              :disabled="!canPlay"
              :loading="!!starting"
              @click="startGame(id)"
            >
              <span class="hidden sm:inline">Spielen</span>
            </UButton>
          </UTooltip>
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UForm
        ref="form"
        :schema="quizSchema"
        :state="state"
        :disabled="readonly"
        class="shrink-0 flex flex-col lg:flex-row min-h-full"
        @submit="onSubmit"
        @error="onError"
      >
        <!-- Left: quiz meta + question list -->
        <aside class="lg:w-80 shrink-0 border-b lg:border-b-0 lg:border-r border-default p-4 flex flex-col gap-4">
          <UAlert
            v-if="readonly"
            icon="i-lucide-eye"
            color="neutral"
            variant="subtle"
            :title="`Quiz von ${data?.authorName}`"
            description="Du kannst es ansehen und duplizieren, aber nicht bearbeiten."
          />
          <UAlert
            v-else-if="state.status === 'draft'"
            icon="i-lucide-pencil-line"
            color="warning"
            variant="subtle"
            title="Entwurf"
            description="Prüfe die Fragen und stelle das Quiz dann auf „Bereit“, um es spielen zu können."
          />

          <UFormField
            label="Titel"
            name="title"
          >
            <UInput
              v-model="state.title"
              class="w-full"
            />
          </UFormField>
          <UFormField
            label="Beschreibung"
            name="description"
          >
            <UTextarea
              :model-value="state.description ?? undefined"
              :rows="2"
              autoresize
              class="w-full"
              @update:model-value="state.description = $event"
            />
          </UFormField>
          <UFormField
            label="Tags"
            name="tags"
            help="Enter zum Hinzufügen, z. B. LF8"
          >
            <UInputTags
              v-model="state.tags"
              :max-length="30"
              class="w-full"
            />
          </UFormField>

          <USeparator />

          <div class="flex items-center justify-between">
            <h2 class="font-semibold">
              Fragen <span class="text-muted font-normal">({{ state.questions.length }})</span>
            </h2>
            <UDropdownMenu
              v-if="!readonly"
              :items="addItems"
              :content="{ align: 'end' }"
            >
              <UButton
                icon="i-lucide-plus"
                size="sm"
              >
                Frage
              </UButton>
            </UDropdownMenu>
          </div>

          <ol class="flex flex-col gap-1">
            <li
              v-for="(question, i) in state.questions"
              :key="i"
              class="group flex items-center gap-2 rounded-lg px-2 py-1.5 cursor-pointer"
              :class="selected === i ? 'bg-elevated' : 'hover:bg-elevated/50'"
              @click="selected = i"
            >
              <span class="text-xs text-muted w-5 text-right tabular-nums">{{ i + 1 }}</span>
              <UIcon
                :name="QUESTION_TYPE_ICONS[question.type]"
                class="size-4 shrink-0 text-muted"
              />
              <span
                class="flex-1 truncate text-sm"
                :class="{ 'text-muted italic': !question.text.trim() }"
              >{{ question.text.trim() || 'Ohne Text' }}</span>
              <UIcon
                v-if="hasErrors(i)"
                name="i-lucide-circle-alert"
                class="size-4 text-error shrink-0"
              />
              <UDropdownMenu
                v-if="!readonly"
                :items="questionActions(i)"
                :content="{ align: 'end' }"
              >
                <UButton
                  icon="i-lucide-ellipsis-vertical"
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  aria-label="Aktionen"
                  @click.stop
                />
              </UDropdownMenu>
            </li>
          </ol>
        </aside>

        <!-- Right: selected question -->
        <section class="flex-1 min-w-0 p-4 sm:p-6">
          <QuizQuestionEditor
            v-if="current"
            :key="selected"
            v-model="current"
            :index="selected"
            :disabled="readonly"
          />
          <UEmpty
            v-else
            icon="i-lucide-message-circle-question"
            title="Noch keine Fragen"
            :description="readonly ? 'Dieses Quiz ist leer.' : 'Füge über „+ Frage“ die erste Frage hinzu.'"
            class="mt-12"
          />
        </section>
      </UForm>
    </template>
  </UDashboardPanel>
</template>
