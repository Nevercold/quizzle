<script setup lang="ts">
// Edits one question in place. Field names are full paths (questions.N.…) so the
// parent UForm can attach validation errors from the shared quiz schema.
const q = defineModel<Question>({ required: true })
const props = defineProps<{ index: number, disabled?: boolean }>()

const name = (path: string) => `questions.${props.index}.${path}`

const typeItems = QUESTION_TYPES.map(t => ({ label: QUESTION_TYPE_LABELS[t], value: t }))
const codeLangItems = CODE_LANGUAGES.map(l => ({ label: l, value: l }))

/** Switching the type keeps the shared fields and resets the type-specific part. */
function changeType(type: QuestionType) {
  if (type === q.value.type) return
  const { text, code, codeLang, imageId, timeLimitSec, points, id } = q.value
  q.value = { ...newQuestion(type), id, text, code, codeLang, imageId, timeLimitSec, points }
}

const showCode = ref(!!q.value.code)
watch(() => props.index, () => (showCode.value = !!q.value.code))
function removeCode() {
  q.value.code = null
  q.value.codeLang = null
  showCode.value = false
}

// --- choice questions ---
function setCorrect(i: number) {
  if (q.value.type === 'single') q.value.options.forEach((o, j) => (o.isCorrect = i === j))
  else if (q.value.type === 'multiple') q.value.options[i]!.isCorrect = !q.value.options[i]!.isCorrect
}
function addOption() {
  if ((q.value.type === 'single' || q.value.type === 'multiple') && q.value.options.length < MAX_CHOICE_OPTIONS) {
    q.value.options.push({ text: '', isCorrect: false })
  }
}
function removeOption(i: number) {
  if (q.value.type !== 'single' && q.value.type !== 'multiple') return
  const [removed] = q.value.options.splice(i, 1)
  // Single choice must keep exactly one correct answer
  if (q.value.type === 'single' && removed?.isCorrect && q.value.options[0]) q.value.options[0].isCorrect = true
}

// --- ordering ---
function moveItem(i: number, delta: -1 | 1) {
  if (q.value.type !== 'order') return
  const items = q.value.items
  const j = i + delta
  if (j < 0 || j >= items.length) return
  ;[items[i], items[j]] = [items[j]!, items[i]!]
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="grid gap-4 sm:grid-cols-[1fr_auto_auto]">
      <UFormField
        label="Fragetyp"
        :name="name('type')"
      >
        <USelect
          :model-value="q.type"
          :items="typeItems"
          :disabled="disabled"
          class="w-full"
          @update:model-value="changeType"
        />
      </UFormField>
      <UFormField
        label="Zeit (Sek.)"
        :name="name('timeLimitSec')"
      >
        <UInput
          v-model.number="q.timeLimitSec"
          type="number"
          min="5"
          max="240"
          :disabled="disabled"
          class="w-28"
        />
      </UFormField>
      <UFormField
        label="Punkte"
        :name="name('points')"
      >
        <UInput
          v-model.number="q.points"
          type="number"
          min="0"
          max="2000"
          step="100"
          :disabled="disabled"
          class="w-28"
        />
      </UFormField>
    </div>

    <UFormField
      label="Frage"
      :name="name('text')"
    >
      <UTextarea
        v-model="q.text"
        :rows="2"
        autoresize
        :maxrows="8"
        placeholder="Was möchtest du fragen?"
        :disabled="disabled"
        class="w-full"
        :ui="{ base: 'text-lg' }"
      />
    </UFormField>

    <!-- Code block -->
    <div
      v-if="showCode"
      class="flex flex-col gap-2"
    >
      <div class="flex items-center justify-between gap-2">
        <UFormField
          label="Code"
          :name="name('codeLang')"
          class="flex items-center gap-3"
        >
          <USelect
            :model-value="q.codeLang ?? undefined"
            :items="codeLangItems"
            placeholder="Sprache"
            size="sm"
            :disabled="disabled"
            class="w-36"
            @update:model-value="q.codeLang = $event"
          />
        </UFormField>
        <UButton
          v-if="!disabled"
          icon="i-lucide-x"
          size="xs"
          color="neutral"
          variant="ghost"
          @click="removeCode"
        >
          Code entfernen
        </UButton>
      </div>
      <UFormField :name="name('code')">
        <UTextarea
          :model-value="q.code ?? undefined"
          :rows="5"
          autoresize
          :maxrows="20"
          spellcheck="false"
          placeholder="SELECT * FROM kunden;"
          :disabled="disabled"
          class="w-full"
          :ui="{ base: 'font-mono text-sm' }"
          @update:model-value="q.code = $event"
        />
      </UFormField>
    </div>

    <div class="flex flex-wrap items-start gap-2">
      <UButton
        v-if="!showCode && !disabled"
        icon="i-lucide-code"
        color="neutral"
        variant="outline"
        size="sm"
        @click="showCode = true"
      >
        Code-Block hinzufügen
      </UButton>
      <QuizImageField
        v-model="q.imageId"
        :disabled="disabled"
      />
    </div>

    <USeparator />

    <!-- Single / multiple choice -->
    <UFormField
      v-if="q.type === 'single' || q.type === 'multiple'"
      :label="q.type === 'single' ? 'Antworten (genau eine richtig)' : 'Antworten (mindestens eine richtig)'"
      :name="name('options')"
    >
      <div class="flex flex-col gap-2">
        <div
          v-for="(option, i) in q.options"
          :key="i"
          class="flex items-center gap-2"
        >
          <AnswerShape :index="i" />
          <UFormField
            :name="name(`options.${i}.text`)"
            class="flex-1"
          >
            <UInput
              v-model="option.text"
              :placeholder="`Antwort ${i + 1}`"
              :disabled="disabled"
              class="w-full"
            />
          </UFormField>
          <UButton
            :icon="option.isCorrect ? 'i-lucide-circle-check' : 'i-lucide-circle'"
            :color="option.isCorrect ? 'success' : 'neutral'"
            :variant="option.isCorrect ? 'soft' : 'ghost'"
            :aria-label="option.isCorrect ? 'Richtig' : 'Als richtig markieren'"
            :disabled="disabled"
            class="sm:w-28 justify-center"
            @click="setCorrect(i)"
          >
            <span class="hidden sm:inline">{{ option.isCorrect ? 'Richtig' : 'Falsch' }}</span>
          </UButton>
          <UButton
            v-if="!disabled"
            icon="i-lucide-trash-2"
            color="neutral"
            variant="ghost"
            aria-label="Antwort entfernen"
            :disabled="q.options.length <= 2"
            @click="removeOption(i)"
          />
        </div>
        <UButton
          v-if="!disabled && q.options.length < MAX_CHOICE_OPTIONS"
          icon="i-lucide-plus"
          color="neutral"
          variant="ghost"
          size="sm"
          class="self-start"
          @click="addOption"
        >
          Antwort hinzufügen
        </UButton>
      </div>
    </UFormField>

    <!-- True / false -->
    <UFormField
      v-else-if="q.type === 'truefalse'"
      label="Richtige Antwort"
      :name="name('correct')"
    >
      <div class="grid grid-cols-2 gap-3 max-w-md">
        <UButton
          v-for="value in [true, false]"
          :key="String(value)"
          :icon="value ? 'i-lucide-check' : 'i-lucide-x'"
          size="lg"
          block
          :color="q.correct === value ? (value ? 'success' : 'error') : 'neutral'"
          :variant="q.correct === value ? 'solid' : 'outline'"
          :disabled="disabled"
          @click="q.correct = value"
        >
          {{ value ? 'Wahr' : 'Falsch' }}
        </UButton>
      </div>
    </UFormField>

    <!-- Ordering -->
    <UFormField
      v-else-if="q.type === 'order'"
      label="Elemente in der richtigen Reihenfolge"
      description="Von oben (zuerst) nach unten (zuletzt). Beim Spielen werden sie gemischt."
      :name="name('items')"
    >
      <div class="flex flex-col gap-2">
        <div
          v-for="(item, i) in q.items"
          :key="i"
          class="flex items-center gap-2"
        >
          <span class="grid place-items-center size-7 shrink-0 rounded-lg bg-elevated text-sm font-semibold">{{ i + 1 }}</span>
          <UFormField
            :name="name(`items.${i}.text`)"
            class="flex-1"
          >
            <UInput
              v-model="item.text"
              :placeholder="`Element ${i + 1}`"
              :disabled="disabled"
              class="w-full"
            />
          </UFormField>
          <template v-if="!disabled">
            <UButton
              icon="i-lucide-arrow-up"
              color="neutral"
              variant="ghost"
              aria-label="Nach oben"
              :disabled="i === 0"
              @click="moveItem(i, -1)"
            />
            <UButton
              icon="i-lucide-arrow-down"
              color="neutral"
              variant="ghost"
              aria-label="Nach unten"
              :disabled="i === q.items.length - 1"
              @click="moveItem(i, 1)"
            />
            <UButton
              icon="i-lucide-trash-2"
              color="neutral"
              variant="ghost"
              aria-label="Element entfernen"
              :disabled="q.items.length <= 2"
              @click="q.items.splice(i, 1)"
            />
          </template>
        </div>
        <UButton
          v-if="!disabled && q.items.length < MAX_ORDER_ITEMS"
          icon="i-lucide-plus"
          color="neutral"
          variant="ghost"
          size="sm"
          class="self-start"
          @click="q.items.push({ text: '' })"
        >
          Element hinzufügen
        </UButton>
      </div>
    </UFormField>

    <!-- Estimate -->
    <div
      v-else-if="q.type === 'estimate'"
      class="grid grid-cols-2 sm:grid-cols-3 gap-4"
    >
      <UFormField
        label="Richtiger Wert"
        :name="name('estimate.correct')"
        class="col-span-2 sm:col-span-1"
      >
        <UInput
          v-model.number="q.estimate.correct"
          type="number"
          step="any"
          :disabled="disabled"
          class="w-full"
        />
      </UFormField>
      <UFormField
        label="Toleranz (±)"
        description="Volle Punkte innerhalb"
        :name="name('estimate.tolerance')"
      >
        <UInput
          v-model.number="q.estimate.tolerance"
          type="number"
          min="0"
          step="any"
          :disabled="disabled"
          class="w-full"
        />
      </UFormField>
      <UFormField
        label="0 Punkte ab Abstand"
        description="Dazwischen anteilig"
        :name="name('estimate.zeroDistance')"
      >
        <UInput
          v-model.number="q.estimate.zeroDistance"
          type="number"
          min="0"
          step="any"
          :disabled="disabled"
          class="w-full"
        />
      </UFormField>
      <UFormField
        label="Schrittweite"
        :name="name('estimate.step')"
      >
        <UInput
          v-model.number="q.estimate.step"
          type="number"
          min="0"
          step="any"
          :disabled="disabled"
          class="w-full"
        />
      </UFormField>
      <UFormField
        label="Minimum"
        :name="name('estimate.min')"
      >
        <UInput
          v-model.number="q.estimate.min"
          type="number"
          step="any"
          :disabled="disabled"
          class="w-full"
        />
      </UFormField>
      <UFormField
        label="Maximum"
        :name="name('estimate.max')"
      >
        <UInput
          v-model.number="q.estimate.max"
          type="number"
          step="any"
          :disabled="disabled"
          class="w-full"
        />
      </UFormField>
    </div>
  </div>
</template>
