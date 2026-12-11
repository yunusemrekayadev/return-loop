<script setup lang="ts">
import { ArrowDownToLine, Camera, ImagePlus, Package, ScanLine, X } from '@lucide/vue'
import { codePattern, containerKinds, extractCode, nextAction, type ContainerDetail, type ContainerKind, type Locale, type LocationReport } from '../../shared/flow'
import { errorCode, type Copy, type ErrorCode } from '../lib/copy'
import { localDate } from '../lib/display'

type Mode = 'scan' | 'detail' | 'register' | 'location'
const props = defineProps<{ mode: Mode, code?: string, locations: LocationReport[], copy: Copy, locale: Locale }>()
const emit = defineEmits<{ dismiss: [], changed: [event: 'handoff' | 'container' | 'location' | 'resync'], history: [code: string], sessionExpired: [] }>()
const dialog = useTemplateRef<HTMLDialogElement>('operation')
const video = useTemplateRef<HTMLVideoElement>('preview')
const codeField = useTemplateRef<HTMLInputElement>('codeField')
const title = useTemplateRef<HTMLElement>('operationTitle')
const mode = ref(props.mode)
const raw = ref('')
const detail = ref<ContainerDetail>()
const qr = ref('')
const station = ref('')
const kind = ref<ContainerKind>('box')
const locationName = ref('')
const locationArea = ref('')
const locationId = ref('')
const pending = ref(false)
const error = ref<ErrorCode>()
const camera = ref(false)
const ownNotice = ref(false)
const requestKeys = new Map<string, string>()
const headers = { 'x-returnloop-request': '1' }

let stream: MediaStream | undefined
let frameId = 0
let cameraRun = 0

function stopCamera() {
  cameraRun++
  cancelAnimationFrame(frameId)
  stream?.getTracks().forEach(track => track.stop())
  stream = undefined
  if (video.value) video.value.srcObject = null
  camera.value = false
}

async function findContainer(value: string) {
  if (pending.value) return
  error.value = undefined
  const code = extractCode(value)
  if (!code) {
    error.value = 'invalid_code'
    return
  }
  stopCamera()
  pending.value = true
  try {
    await showContainer(code)
  }
  catch (exception) {
    mode.value = 'scan'
    raw.value = code
    showError(exception)
  }
  finally {
    pending.value = false
  }
}

async function showContainer(code: string) {
  const loaded = await $fetch<ContainerDetail>('/api/containers/' + code)
  detail.value = loaded
  station.value = loaded.container.status === 'available' ? loaded.container.locationId : ''
  mode.value = 'detail'
  qr.value = ''
  const url = new URL('/' + props.locale, window.location.origin)
  url.searchParams.set('container', code)
  try {
    const { toDataURL } = await import('qrcode')
    qr.value = await toDataURL(url.href, { width: 276, margin: 2, color: { dark: '#231c35', light: '#ffffff' } })
  }
  catch {
    // Handoffs remain available even when QR rendering fails.
  }
  await nextTick()
  title.value?.focus()
}

function showError(exception: unknown) {
  error.value = errorCode(exception)
  if (error.value === 'sign_in_required') emit('sessionExpired')
}

async function record() {
  if (pending.value || !detail.value || !station.value) return
  const { code, version, status } = detail.value.container
  const action = nextAction(status)
  const fingerprint = [code, version, action, station.value].join(':')
  const requestId = requestKeys.get(fingerprint) ?? crypto.randomUUID()
  requestKeys.set(fingerprint, requestId)
  pending.value = true
  error.value = undefined
  ownNotice.value = false
  try {
    await $fetch('/api/movements', { method: 'POST', headers, body: { code, version, action, locationId: station.value, requestId } })
    ownNotice.value = true
    emit('changed', 'handoff')
    await showContainer(code)
  }
  catch (exception) {
    showError(exception)
    if (errorCode(exception) === 'stale_container') {
      await showContainer(code).catch(showError)
      emit('changed', 'resync')
      ownNotice.value = false
    }
  }
  finally {
    pending.value = false
  }
}

async function addContainer() {
  if (pending.value) return
  const code = raw.value.trim().toUpperCase()
  if (!codePattern.test(code)) {
    error.value = 'invalid_code'
    return
  }
  pending.value = true
  error.value = undefined
  try {
    await $fetch('/api/containers', { method: 'POST', headers, body: { code, kind: kind.value, locationId: station.value } })
    emit('changed', 'container')
    await showContainer(code)
  }
  catch (exception) {
    showError(exception)
  }
  finally {
    pending.value = false
  }
}

async function addLocation() {
  if (pending.value) return
  pending.value = true
  error.value = undefined
  try {
    await $fetch('/api/locations', {
      method: 'POST',
      headers,
      body: { id: locationId.value.trim(), name: locationName.value, area: locationArea.value },
    })
    emit('changed', 'location')
    dismiss()
  }
  catch (exception) {
    showError(exception)
  }
  finally {
    pending.value = false
  }
}

function framePixels(canvas: HTMLCanvasElement, image: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(1, 1024 / Math.max(width, height))
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context?.drawImage(image, 0, 0, canvas.width, canvas.height)
  return context?.getImageData(0, 0, canvas.width, canvas.height)
}

async function openImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || pending.value) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8_388_608) {
    error.value = 'qr_file'
    return
  }
  stopCamera()
  try {
    const [bitmap, { default: decode }] = await Promise.all([createImageBitmap(file), import('jsqr')])
    const pixels = framePixels(document.createElement('canvas'), bitmap, bitmap.width, bitmap.height)
    bitmap.close()
    const result = pixels ? decode(pixels.data, pixels.width, pixels.height) : null
    if (result && extractCode(result.data)) await findContainer(result.data)
    else error.value = 'qr_missing'
  }
  catch {
    error.value = 'qr_missing'
  }
}

async function startCamera() {
  if (camera.value || pending.value) return
  error.value = undefined
  camera.value = true
  const request = ++cameraRun
  try {
    const feed = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
    if (request !== cameraRun) {
      feed.getTracks().forEach(track => track.stop())
      return
    }
    stream = feed
    await nextTick()
    const target = video.value
    if (!target) throw new Error('Video preview unavailable')
    target.srcObject = feed
    await target.play()
    const { default: decode } = await import('jsqr')
    const canvas = document.createElement('canvas')
    let sampled = 0
    const frame = (now: number) => {
      if (request !== cameraRun) return
      if (target.videoWidth && now - sampled >= 180) {
        sampled = now
        const pixels = framePixels(canvas, target, target.videoWidth, target.videoHeight)
        const result = pixels ? decode(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' }) : null
        if (result && extractCode(result.data)) {
          void findContainer(result.data)
          return
        }
      }
      frameId = requestAnimationFrame(frame)
    }
    frameId = requestAnimationFrame(frame)
  }
  catch {
    if (request === cameraRun) {
      stopCamera()
      error.value = 'camera'
    }
  }
}

function dismiss() {
  stopCamera()
  dialog.value?.close()
  emit('dismiss')
}

onMounted(() => {
  dialog.value?.showModal()
  if (props.mode === 'detail' && props.code) void findContainer(props.code)
  else codeField.value?.focus()
})
onBeforeUnmount(stopCamera)
</script>

<template>
  <dialog ref="operation" aria-labelledby="operation-title" class="operation-dialog" @cancel.prevent="dismiss">
    <div class="dialog-content">
      <button type="button" class="icon-button dialog-close" :aria-label="copy.close" @click="dismiss"><X :size="21" aria-hidden="true" /></button>
      <div class="dialog-mark"><component :is="mode === 'scan' ? ScanLine : Package" :size="22" aria-hidden="true" /></div>
      <h2 id="operation-title" ref="operationTitle" tabindex="-1">
        {{ mode === 'scan' ? copy.scanTitle : mode === 'register' ? copy.register : mode === 'location' ? copy.addLocation : detail?.container.code ?? copy.loading }}
      </h2>
      <p v-if="error" class="form-error" role="alert">{{ copy.errors[error] }}</p>
      <p v-if="ownNotice" class="form-success" role="status">{{ copy.handoffSaved }}</p>

      <template v-if="mode === 'scan'">
        <p class="dialog-copy">{{ copy.scanInstructions }}</p>
        <div class="scan-tools">
          <button type="button" class="button secondary" @click="camera ? stopCamera() : startCamera()"><Camera :size="18" aria-hidden="true" />{{ camera ? copy.stopCamera : copy.camera }}</button>
          <label class="button secondary upload-button">
            <ImagePlus :size="18" aria-hidden="true" />{{ copy.image }}
            <input :aria-label="copy.image" type="file" accept="image/png,image/jpeg,image/webp" @change="openImage">
          </label>
        </div>
        <div v-if="camera" class="camera-region">
          <video ref="preview" muted playsinline :aria-label="copy.liveCamera" />
          <p>{{ copy.cameraHelp }}</p>
        </div>
        <form class="dialog-form" @submit.prevent="findContainer(raw)">
          <label for="scan-code">{{ copy.code }}</label>
          <input id="scan-code" ref="codeField" v-model="raw" :placeholder="copy.codeHint" autocomplete="off" maxlength="512" required>
          <button type="submit" class="button primary" :disabled="pending">{{ pending ? copy.loading : copy.lookup }}</button>
        </form>
      </template>

      <form v-else-if="mode === 'register'" class="dialog-form" @submit.prevent="addContainer">
        <p class="dialog-copy">{{ copy.registerCopy }}</p>
        <label for="new-code">{{ copy.code }}</label>
        <input id="new-code" ref="codeField" v-model="raw" placeholder="RL-0142" maxlength="10" autocomplete="off" aria-describedby="new-code-help" required>
        <small id="new-code-help">{{ copy.registerHint }}</small>
        <label for="new-kind">{{ copy.type }}</label>
        <select id="new-kind" v-model="kind">
          <option v-for="item in containerKinds" :key="item" :value="item">{{ copy.kinds[item] }}</option>
        </select>
        <label for="new-station">{{ copy.place }}</label>
        <select id="new-station" v-model="station" required>
          <option value="">{{ copy.chooseLocation }}</option>
          <option v-for="place in locations" :key="place.id" :value="place.id">{{ place.name }}</option>
        </select>
        <button type="submit" class="button primary" :disabled="pending">{{ pending ? copy.saving : copy.save }}</button>
      </form>

      <form v-else-if="mode === 'location'" class="dialog-form" @submit.prevent="addLocation">
        <p class="dialog-copy">{{ copy.locationCopy }}</p>
        <label for="location-name">{{ copy.locationName }}</label>
        <input id="location-name" v-model="locationName" minlength="2" maxlength="80" required>
        <label for="location-area">{{ copy.area }}</label>
        <input id="location-area" v-model="locationArea" minlength="2" maxlength="80" required>
        <label for="location-id">{{ copy.locationId }}</label>
        <input id="location-id" v-model="locationId" maxlength="48" aria-describedby="location-id-help" autocomplete="off" required>
        <small id="location-id-help">{{ copy.locationHint }}</small>
        <button type="submit" class="button primary" :disabled="pending">{{ pending ? copy.saving : copy.save }}</button>
      </form>

      <template v-else-if="detail">
        <p class="dialog-copy">{{ copy.kinds[detail.container.kind] }} · {{ detail.container.locationName }}</p>
        <div class="detail-layout">
          <div class="handoff">
            <span class="status-pill" :class="detail.container.status">{{ copy[detail.container.status] }}</span>
            <p v-if="detail.container.dueAt" class="due-date">{{ copy.due }} {{ localDate(detail.container.dueAt, locale) }}</p>
            <form class="dialog-form" @submit.prevent="record">
              <label for="handoff-station">{{ detail.container.status === 'out' ? copy.returnAt : copy.pickupAt }}</label>
              <select id="handoff-station" v-model="station" :disabled="detail.container.status === 'available'" required>
                <option value="">{{ copy.chooseLocation }}</option>
                <option v-for="place in locations" :key="place.id" :value="place.id">{{ place.name }}</option>
              </select>
              <button class="button primary" type="submit" :disabled="pending || !station">{{ pending ? copy.saving : copy[nextAction(detail.container.status)] }}</button>
            </form>
          </div>
          <div v-if="qr" class="qr-card">
            <img :src="qr" width="132" height="132" :alt="copy.label + ' ' + detail.container.code">
            <a :download="detail.container.code + '.png'" :href="qr" class="qr-download"><ArrowDownToLine :size="15" aria-hidden="true" />{{ copy.download }}</a>
          </div>
        </div>
        <section class="dialog-history" aria-labelledby="dialog-history-title">
          <h3 id="dialog-history-title">{{ copy.history }}</h3>
          <MovementList :movements="detail.movements.slice(0, 5)" :copy="copy" :locale="locale" @select="$emit('history', $event)" />
          <button type="button" class="text-button" @click="$emit('history', detail.container.code)">{{ copy.fullHistory }}</button>
        </section>
      </template>
      <p v-else class="loading" role="status">{{ copy.loading }}</p>
    </div>
  </dialog>
</template>
