<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { HostView, TeamMode } from '#shared/utils/game'

// Lobby on the projector: joined players (pop-in animation) and the optional team mode
// (switch, team count, automatic / self-chosen assignment, editable names, moving players).
const props = defineProps<{ view: HostView }>()
const emit = defineEmits<{
  kick: [player: { id: string, nickname: string }]
  teams: [config: { enabled: boolean, count: number, mode: TeamMode }]
  rename: [teamId: string, name: string]
  move: [playerId: string, teamId: string]
}>()

type LobbyPlayer = HostView['players'][number]

const teamCount = computed(() => props.view.teams?.length || 2)
const countItems = Array.from({ length: TEAM_MAX - TEAM_MIN + 1 }, (_, i) => ({ label: `${i + TEAM_MIN} Teams`, value: i + TEAM_MIN }))

function configure(patch: Partial<{ enabled: boolean, count: number, mode: TeamMode }>) {
  emit('teams', { enabled: !!props.view.teamMode, count: teamCount.value, mode: props.view.teamMode ?? 'auto', ...patch })
}

const columns = computed(() => {
  const teams = (props.view.teams ?? []).map(t => ({ ...t, players: props.view.players.filter(p => p.teamId === t.id) }))
  const unassigned = props.view.players.filter(p => !p.teamId)
  return unassigned.length
    ? [...teams, { id: '', name: 'Noch ohne Team', color: 'var(--ui-border-accented)', players: unassigned }]
    : teams
})

function menu(p: LobbyPlayer): DropdownMenuItem[][] {
  const moves = (props.view.teams ?? []).filter(t => t.id !== p.teamId).map(t => ({
    label: `Zu „${t.name}“`,
    icon: 'i-lucide-arrow-right-left',
    onSelect: () => emit('move', p.id, t.id),
  }))
  const kick = { label: 'Entfernen', icon: 'i-lucide-user-x', color: 'error' as const, onSelect: () => emit('kick', p) }
  return moves.length ? [moves, [kick]] : [[kick]]
}

// Inline editing of team names
const editing = ref<string | null>(null)
const draft = ref('')
function startEdit(team: { id: string, name: string }) {
  editing.value = team.id
  draft.value = team.name
}
function saveEdit(team: { id: string, name: string }) {
  const name = draft.value.trim()
  if (name && name.length <= TEAM_NAME_MAX && name !== team.name) emit('rename', team.id, name)
  editing.value = null
}
</script>

<template>
  <div class="w-full max-w-6xl flex flex-col gap-5">
    <div class="flex flex-wrap items-center justify-center gap-3">
      <USwitch
        :model-value="!!view.teamMode"
        label="Team-Modus"
        size="lg"
        @update:model-value="enabled => configure({ enabled })"
      />
      <template v-if="view.teamMode">
        <USelect
          :model-value="teamCount"
          :items="countItems"
          class="w-36"
          aria-label="Anzahl Teams"
          @update:model-value="count => configure({ count })"
        />
        <UFieldGroup>
          <UButton
            color="neutral"
            :variant="view.teamMode === 'auto' ? 'solid' : 'outline'"
            icon="i-lucide-shuffle"
            @click="configure({ mode: 'auto' })"
          >
            Automatisch
          </UButton>
          <UButton
            color="neutral"
            :variant="view.teamMode === 'self' ? 'solid' : 'outline'"
            icon="i-lucide-hand"
            @click="configure({ mode: 'self' })"
          >
            Selbst wählen
          </UButton>
        </UFieldGroup>
      </template>
    </div>

    <p class="text-center text-xl text-muted">
      {{ view.players.length }} {{ view.players.length === 1 ? 'Person ist' : 'Personen sind' }} dabei
      <span
        v-if="view.players.length"
        class="text-sm"
      >· anklicken für Optionen</span>
    </p>

    <!-- Without teams -->
    <TransitionGroup
      v-if="!view.teamMode"
      tag="div"
      name="pop"
      class="flex flex-wrap justify-center gap-3"
    >
      <div
        v-for="p in view.players"
        :key="p.id"
      >
        <UDropdownMenu :items="menu(p)">
          <button
            type="button"
            class="rounded-full bg-elevated px-5 py-2 text-xl font-semibold flex items-center gap-2 hover:bg-accented transition"
            :class="{ 'opacity-50': !p.connected }"
          >
            <span aria-hidden="true">{{ p.avatar }}</span>{{ p.nickname }}
          </button>
        </UDropdownMenu>
      </div>
    </TransitionGroup>

    <!-- Teams -->
    <div
      v-else
      class="grid gap-4 grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]"
    >
      <section
        v-for="col in columns"
        :key="col.id || 'none'"
        class="rounded-2xl border-2 p-3 flex flex-col gap-3"
        :style="{ borderColor: col.color }"
      >
        <header class="flex items-center gap-2 min-w-0">
          <span
            class="shrink-0 size-4 rounded-full"
            :style="{ backgroundColor: col.color }"
          />
          <UInput
            v-if="col.id && editing === col.id"
            v-model="draft"
            autofocus
            size="lg"
            :maxlength="TEAM_NAME_MAX"
            class="flex-1"
            @keydown.enter.prevent.stop="saveEdit(col)"
            @keydown.esc.stop="editing = null"
            @blur="saveEdit(col)"
          />
          <button
            v-else-if="col.id"
            type="button"
            class="group flex-1 min-w-0 flex items-center gap-2 text-left text-xl font-bold"
            title="Namen ändern"
            @click="startEdit(col)"
          >
            <span class="truncate">{{ col.name }}</span>
            <UIcon
              name="i-lucide-pencil"
              class="size-4 shrink-0 text-muted opacity-0 group-hover:opacity-100 transition"
            />
          </button>
          <span
            v-else
            class="flex-1 text-xl font-bold text-muted"
          >{{ col.name }}</span>
          <span class="text-muted tabular-nums">{{ col.players.length }}</span>
        </header>
        <TransitionGroup
          tag="div"
          name="pop"
          class="flex flex-wrap gap-2"
        >
          <div
            v-for="p in col.players"
            :key="p.id"
          >
            <UDropdownMenu :items="menu(p)">
              <button
                type="button"
                class="rounded-full bg-elevated px-3 py-1 text-lg font-semibold flex items-center gap-1.5 hover:bg-accented transition"
                :class="{ 'opacity-50': !p.connected }"
              >
                <span aria-hidden="true">{{ p.avatar }}</span>{{ p.nickname }}
              </button>
            </UDropdownMenu>
          </div>
        </TransitionGroup>
      </section>
    </div>
  </div>
</template>

<style scoped>
.pop-enter-active {
  transition: transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.2s;
}
.pop-enter-from {
  transform: scale(0.4);
  opacity: 0;
}
.pop-leave-active {
  transition: opacity 0.2s;
}
.pop-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .pop-enter-active {
    transition: none;
  }
}
</style>
