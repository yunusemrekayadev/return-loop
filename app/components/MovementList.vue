<script setup lang="ts">
import { ArrowDownLeft, ArrowUpRight, Plus } from '@lucide/vue'
import type { Locale, Movement } from '../../shared/flow'
import type { Copy } from '../lib/copy'
import { localDate } from '../lib/display'

defineProps<{ movements: Movement[], copy: Copy, locale: Locale }>()
defineEmits<{ select: [code: string] }>()

const icons = { registered: Plus, pickup: ArrowUpRight, return: ArrowDownLeft }
</script>

<template>
  <ul v-if="movements.length" class="movement-list">
    <li v-for="entry in movements" :key="entry.id">
      <span class="movement-icon" :class="entry.action"><component :is="icons[entry.action]" :size="17" aria-hidden="true" /></span>
      <div class="movement-main">
        <span>{{ copy.actions[entry.action] }} <button type="button" class="inline-code" @click="$emit('select', entry.code)">{{ entry.code }}</button></span>
        <span>{{ entry.locationName }}</span>
      </div>
      <time :datetime="entry.createdAt">{{ localDate(entry.createdAt, locale) }}</time>
    </li>
  </ul>
  <p v-else class="empty-state">{{ copy.noMovements }}</p>
</template>
