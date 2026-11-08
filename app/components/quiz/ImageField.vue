<script setup lang="ts">
// Upload/preview/remove of a question image. The model is the image id.
const model = defineModel<string | null | undefined>({ required: true })
defineProps<{ disabled?: boolean }>()

const toast = useToast()
const input = useTemplateRef<HTMLInputElement>('input')
const uploading = ref(false)

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/avif'
const MAX_BYTES = 10 * 1024 * 1024

async function onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  ;(event.target as HTMLInputElement).value = ''
  if (!file) return
  if (file.size > MAX_BYTES) {
    toast.add({ title: 'Das Bild ist zu groß (max. 10 MB).', color: 'error' })
    return
  }

  uploading.value = true
  try {
    const body = new FormData()
    body.append('file', file)
    const res = await $fetch<{ id: string }>('/api/images', { method: 'POST', body })
    model.value = res.id
  }
  catch (err) {
    toast.add({ title: errorMessage(err, 'Upload fehlgeschlagen'), color: 'error' })
  }
  finally {
    uploading.value = false
  }
}
</script>

<template>
  <div>
    <input
      ref="input"
      type="file"
      :accept="ACCEPT"
      class="hidden"
      @change="onFile"
    >

    <div
      v-if="model"
      class="relative inline-block"
    >
      <img
        :src="imageUrl(model, 800)"
        alt="Bild zur Frage"
        class="max-h-48 rounded-lg border border-default"
      >
      <div
        v-if="!disabled"
        class="absolute top-2 right-2 flex gap-1"
      >
        <UButton
          icon="i-lucide-replace"
          size="xs"
          color="neutral"
          variant="solid"
          aria-label="Bild ersetzen"
          :loading="uploading"
          @click="input?.click()"
        />
        <UButton
          icon="i-lucide-trash-2"
          size="xs"
          color="error"
          variant="solid"
          aria-label="Bild entfernen"
          @click="model = null"
        />
      </div>
    </div>

    <UButton
      v-else-if="!disabled"
      icon="i-lucide-image-plus"
      color="neutral"
      variant="outline"
      size="sm"
      :loading="uploading"
      @click="input?.click()"
    >
      Bild hinzufügen
    </UButton>
  </div>
</template>
