<template>
  <div>
    <span class="input-label">{{ title }}</span>
    <div class="flex items-stretch gap-2">
      <label class="group relative flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-primary-300 bg-primary-50/40 p-3 transition hover:border-primary-500 hover:bg-primary-50 focus-within:ring-2 focus-within:ring-primary-500 dark:border-primary-800 dark:bg-dark-800 dark:hover:border-primary-500">
        <input type="file" :accept="accept" :aria-label="title" class="sr-only" @change="choose" />
        <img v-if="thumbnail" :src="thumbnail" alt="" class="h-10 w-12 shrink-0 rounded-lg object-contain" />
        <span v-else class="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white text-primary-600 shadow-sm dark:bg-dark-700 dark:text-primary-300">
          <Icon name="upload" size="md" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-medium text-gray-800 dark:text-gray-100">{{ filename || selectLabel }}</span>
          <span class="block text-xs text-gray-500 dark:text-gray-400">{{ detail }}</span>
        </span>
        <span v-if="filename" class="text-xs font-medium text-primary-700 dark:text-primary-300">{{ t('svgVideo.replace') }}</span>
      </label>
      <button v-if="filename" type="button" class="btn btn-secondary px-3" :aria-label="t('svgVideo.removeFile', { name: filename })"
        @click="$emit('remove')"><Icon name="trash" size="sm" /></button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

defineProps<{ title: string; selectLabel: string; accept: string; detail: string; filename?: string; thumbnail?: string }>()
const emit = defineEmits<{ select: [file: File]; remove: [] }>()
const { t } = useI18n()

function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) emit('select', file)
}
</script>
