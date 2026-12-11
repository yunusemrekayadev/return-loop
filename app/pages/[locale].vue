<script setup lang="ts">
import { ArrowDownLeft, ArrowDownRight, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, CircleAlert, Clock3, Coffee, Layers3, LayoutGrid, LogOut, MapPin, Package, Plus, ScanLine, Search } from '@lucide/vue'
import { extractCode, matchesContainer, type Locale, type MovementPage, type Section, type Snapshot } from '../../shared/flow'
import { copyFor, errorCode, type ErrorCode } from '../lib/copy'
import { fill } from '../lib/display'

definePageMeta({ validate: route => route.params.locale === 'tr' || route.params.locale === 'en' })

interface Session { authenticated: boolean, demo: boolean }

const route = useRoute()
const router = useRouter()
const request = useRequestFetch()
const locale = computed<Locale>(() => route.params.locale === 'en' ? 'en' : 'tr')
const copy = computed(() => copyFor(locale.value))
useHead(() => ({
  htmlAttrs: { lang: locale.value },
  title: 'ReturnLoop — ' + copy.value.brandLabel,
  meta: [{ name: 'description', content: copy.value.intro }],
}))

const { data: boot } = await useAsyncData('returnloop-workspace', async () => {
  const session = await request<Session>('/api/session')
  const snapshot = session.authenticated ? await request<Snapshot>('/api/operations').catch(() => null) : null
  return { session, snapshot }
})

const session = ref<Session>(boot.value?.session ?? { authenticated: false, demo: false })
const snapshot = ref<Snapshot | null>(boot.value?.snapshot ?? null)
const sessionError = ref<ErrorCode>()
const workspaceError = ref(!boot.value || (session.value.authenticated && !snapshot.value))
const historyError = ref(false)
const historyLoading = ref(false)
const loading = ref(false)
const sessionKey = ref('')
const notice = ref('')
const search = ref('')
const statusFilter = ref('')
const locationFilter = ref('')
const inventoryPage = ref(1)
const historyPage = ref(1)
const history = ref<MovementPage>({ movements: [], hasNext: false })
const modal = ref<'scan' | 'detail' | 'register' | 'location'>()
const modalCode = ref('')
const main = useTemplateRef<HTMLElement>('main')
const section = computed<Section>(() => route.query.view === 'movements' || route.query.view === 'locations' ? route.query.view : 'overview')
const historyCode = computed(() => typeof route.query.code === 'string' ? extractCode(route.query.code) : null)
const links = [{ id: 'overview', icon: LayoutGrid }, { id: 'movements', icon: Clock3 }, { id: 'locations', icon: MapPin }] as const
const kindIcons = { bowl: Layers3, box: Package, cup: Coffee }
const headers = { 'x-returnloop-request': '1' }
let historyLoadId = 0
let snapshotLoadId = 0

const filters = computed(() => snapshot.value?.containers.filter(item => matchesContainer(item, search.value, locationFilter.value, statusFilter.value, snapshot.value!.asOf)) ?? [])
const pageLength = 7
const lastInventoryPage = computed(() => Math.max(1, Math.ceil(filters.value.length / pageLength)))
const firstRow = computed(() => (inventoryPage.value - 1) * pageLength)
const inventory = computed(() => filters.value.slice(firstRow.value, firstRow.value + pageLength))

function linkFor(view: Section, language = locale.value, code?: string) {
  return { path: '/' + language, query: { ...(view === 'overview' ? {} : { view }), ...(code ? { code } : {}) } }
}

function languageLink(language: Locale) {
  return { path: '/' + language, query: { ...route.query } }
}

function expired() {
  if (session.value.demo) return
  session.value = { authenticated: false, demo: false }
  snapshot.value = null
  modal.value = undefined
  sessionError.value = 'sign_in_required'
}

async function refresh() {
  const requestId = ++snapshotLoadId
  loading.value = true
  workspaceError.value = false
  try {
    const result = await $fetch<Snapshot>('/api/operations')
    if (requestId === snapshotLoadId && session.value.authenticated) snapshot.value = result
  }
  catch (error) {
    if (requestId === snapshotLoadId) {
      if (errorCode(error) === 'sign_in_required') expired()
      else workspaceError.value = true
    }
  }
  finally {
    if (requestId === snapshotLoadId) loading.value = false
  }
}

async function signIn() {
  if (loading.value) return
  loading.value = true
  sessionError.value = undefined
  try {
    session.value = await $fetch<Session>('/api/session', { method: 'POST', headers, body: { key: sessionKey.value } })
    sessionKey.value = ''
    await refresh()
    openLabel()
    if (section.value === 'movements') await refreshHistory()
  }
  catch (error) {
    sessionError.value = errorCode(error)
  }
  finally {
    loading.value = false
  }
}

async function signOut() {
  if (loading.value) return
  try {
    session.value = await $fetch<Session>('/api/session', { method: 'DELETE', headers, body: {} })
    snapshot.value = null
    history.value = { movements: [], hasNext: false }
    notice.value = ''
    await nextTick()
    main.value?.focus()
  }
  catch (error) {
    sessionError.value = errorCode(error)
  }
}

async function refreshHistory() {
  const requestId = ++historyLoadId
  historyError.value = false
  historyLoading.value = true
  try {
    const result = await $fetch<MovementPage>('/api/movements', { query: { page: historyPage.value, code: historyCode.value ?? undefined } })
    if (requestId === historyLoadId) history.value = result
  }
  catch (error) {
    if (requestId === historyLoadId) {
      if (errorCode(error) === 'sign_in_required') expired()
      else historyError.value = true
    }
  }
  finally {
    if (requestId === historyLoadId) historyLoading.value = false
  }
}

function openLabel() {
  const value = route.query.container
  if (session.value.authenticated && typeof value === 'string') {
    const code = extractCode(value)
    if (code) selectContainer(code)
  }
}

function selectContainer(code: string) {
  modalCode.value = code
  modal.value = 'detail'
}

function dismiss() {
  modal.value = undefined
  if (route.query.container) {
    const query = { ...route.query }
    delete query.container
    void router.replace({ query })
  }
}

async function viewHistory(code: string) {
  modal.value = undefined
  await router.push(linkFor('movements', locale.value, code))
}

async function changed(event: 'handoff' | 'container' | 'location' | 'resync') {
  if (event !== 'resync') {
    notice.value = event === 'handoff' ? copy.value.handoffSaved : event === 'container' ? copy.value.containerSaved : copy.value.locationSaved
  }
  await refresh()
  if (section.value === 'movements') await refreshHistory()
}

async function viewInventory(id: string) {
  search.value = ''
  statusFilter.value = ''
  locationFilter.value = id
  await router.push(linkFor('overview'))
  await nextTick()
  document.getElementById('inventory-title')?.focus()
}

watch([search, statusFilter, locationFilter], () => { inventoryPage.value = 1 })
watch(lastInventoryPage, value => { if (inventoryPage.value > value) inventoryPage.value = value })
watch([section, historyCode], () => {
  historyPage.value = 1
  if (session.value.authenticated && section.value === 'movements') void refreshHistory()
})
watch(() => route.query.container, openLabel)
watch(historyPage, () => { if (section.value === 'movements') void refreshHistory() })
onMounted(() => {
  openLabel()
  if (session.value.authenticated && section.value === 'movements') void refreshHistory()
})
</script>

<template>
  <div class="shell" :class="{ 'shell-public': !session.authenticated }">
    <a class="skip-link" href="#main">{{ copy.skip }}</a>
    <aside class="sidebar">
      <NuxtLink class="brand" :to="linkFor('overview')" aria-label="ReturnLoop">
        <img src="/mark.svg" width="42" height="42" alt="">
        <span>ReturnLoop</span>
      </NuxtLink>
      <template v-if="session.authenticated">
        <div class="workspace-label">{{ copy.workspace }}</div>
        <nav class="sidebar-nav" :aria-label="copy.nav">
          <NuxtLink v-for="link in links" :key="link.id" :to="linkFor(link.id)" :aria-current="section === link.id ? 'page' : undefined">
            <component :is="link.icon" :size="19" aria-hidden="true" />{{ copy[link.id] }}
          </NuxtLink>
        </nav>
        <NuxtLink v-if="snapshot?.locations.length" :to="linkFor('locations')" class="network-card">
          <MapPin :size="18" aria-hidden="true" />
          <span><strong>{{ copy.network }}</strong><small>{{ snapshot.locations.length }} {{ copy.locations.toLocaleLowerCase(locale) }}</small></span>
        </NuxtLink>
      </template>
    </aside>

    <div class="workspace">
      <header class="topbar">
        <span class="top-context">{{ copy.brandLabel }}</span>
        <div class="top-actions">
          <span v-if="session.demo" class="demo"><span />{{ copy.demo }}</span>
          <nav class="language-picker" :aria-label="copy.language">
            <NuxtLink v-for="language in (['tr', 'en'] as const)" :key="language" :to="languageLink(language)" :lang="language" :hreflang="language" :aria-current="locale === language ? 'page' : undefined">
              {{ language === 'tr' ? 'Türkçe' : 'English' }}
            </NuxtLink>
          </nav>
          <button v-if="session.authenticated && !session.demo" type="button" class="icon-button" :aria-label="copy.signOut" @click="signOut"><LogOut :size="18" aria-hidden="true" /></button>
        </div>
      </header>

      <main id="main" ref="main" class="main" tabindex="-1">
        <p class="sr-only" role="status">{{ notice }}</p>
        <p v-if="session.authenticated && sessionError" class="form-error" role="alert">{{ copy.errors[sessionError] }}</p>

        <section v-if="!session.authenticated" class="login card" aria-labelledby="login-title">
          <div class="dialog-mark"><ScanLine :size="24" aria-hidden="true" /></div>
          <h1 id="login-title">{{ copy.welcome }}</h1>
          <p>{{ copy.welcomeCopy }}</p>
          <p v-if="sessionError" class="form-error" role="alert">{{ copy.errors[sessionError] }}</p>
          <form class="dialog-form" @submit.prevent="signIn">
            <label for="operator-key">{{ copy.operatorKey }}</label>
            <input id="operator-key" v-model="sessionKey" type="password" autocomplete="current-password" maxlength="256" required>
            <button class="button primary" type="submit" :disabled="loading">{{ loading ? copy.loading : copy.signIn }}</button>
          </form>
        </section>

        <template v-else>
          <section class="page-heading">
            <div>
              <h1>{{ section === 'overview' ? copy.heading : copy[section] }}</h1>
              <p>{{ section === 'overview' ? copy.intro : section === 'movements' ? copy.movementCopy : copy.locationsCopy }}</p>
            </div>
            <button v-if="section !== 'locations'" type="button" class="button primary" @click="modal = 'scan'"><ScanLine :size="19" aria-hidden="true" />{{ copy.scan }}</button>
            <button v-else type="button" class="button primary" @click="modal = 'location'"><Plus :size="19" aria-hidden="true" />{{ copy.addLocation }}</button>
          </section>

          <div v-if="workspaceError" class="error-panel" role="alert">
            <CircleAlert :size="20" aria-hidden="true" />{{ copy.unavailable }}
            <button type="button" class="button secondary" @click="refresh">{{ copy.retry }}</button>
          </div>

          <template v-if="section === 'overview'">
            <section class="hero" aria-labelledby="hero-title">
              <div class="hero-copy">
                <p class="hero-tag"><span />{{ copy.program }}</p>
                <h2 id="hero-title">{{ copy.hero }}</h2>
                <p class="hero-description">{{ copy.heroCopy }}</p>
                <NuxtLink class="hero-link" :to="linkFor('movements')">{{ copy.heroLink }}<ArrowRight :size="17" aria-hidden="true" /></NuxtLink>
              </div>
            </section>

            <div v-if="snapshot" class="metrics">
              <article class="metric">
                <div><h2>{{ copy.available }}</h2><p>{{ snapshot.available }}</p><small>{{ copy.ready }}</small></div>
                <span class="metric-icon green"><Package :size="22" aria-hidden="true" /></span>
              </article>
              <article class="metric">
                <div><h2>{{ copy.out }}</h2><p>{{ snapshot.out }}</p><button v-if="snapshot.overdue" class="overdue-filter" type="button" :aria-pressed="statusFilter === 'overdue'" @click="statusFilter = statusFilter === 'overdue' ? '' : 'overdue'">{{ fill(copy.moreOverdue, { count: snapshot.overdue }) }}</button><small v-else>{{ copy.withCustomers }}</small></div>
                <span class="metric-icon violet"><ArrowUpRight :size="22" aria-hidden="true" /></span>
              </article>
              <article class="metric">
                <div><h2>{{ copy.returnedToday }}</h2><p>{{ snapshot.returnedToday }}</p><small>{{ copy.today }}</small></div>
                <span class="metric-icon blue"><ArrowDownLeft :size="22" aria-hidden="true" /></span>
              </article>
            </div>

            <div v-if="snapshot" class="overview-content">
              <section class="card inventory" aria-labelledby="inventory-title">
                <div class="card-heading">
                  <div><h2 id="inventory-title" tabindex="-1">{{ copy.inventory }}</h2><p>{{ copy.inventoryCopy }}</p></div>
                  <button v-if="snapshot.locations.length" class="button secondary compact" type="button" @click="modal = 'register'"><Plus :size="17" aria-hidden="true" />{{ copy.register }}</button>
                </div>
                <div class="inventory-filters">
                  <label class="search-field"><Search :size="17" aria-hidden="true" /><span class="sr-only">{{ copy.search }}</span><input v-model="search" type="search" :placeholder="copy.searchHint"></label>
                  <select v-model="statusFilter" :aria-label="copy.filterStatus">
                    <option value="">{{ copy.allStatuses }}</option><option value="available">{{ copy.available }}</option><option value="out">{{ copy.out }}</option><option value="overdue">{{ copy.overdue }}</option>
                  </select>
                  <select v-model="locationFilter" :aria-label="copy.filterLocation">
                    <option value="">{{ copy.allLocations }}</option><option v-for="where in snapshot.locations" :key="where.id" :value="where.id">{{ where.name }}</option>
                  </select>
                </div>
                <div v-if="inventory.length" class="table-wrap">
                  <table>
                    <caption class="sr-only">{{ copy.inventory }}</caption>
                    <thead><tr><th scope="col">{{ copy.item }}</th><th scope="col">{{ copy.status }}</th><th scope="col">{{ copy.lastLocation }}</th><th scope="col"><span class="sr-only">{{ copy.details }}</span></th></tr></thead>
                    <tbody>
                      <tr v-for="item in inventory" :key="item.code">
                        <td><div class="container-cell"><span class="container-icon"><component :is="kindIcons[item.kind]" :size="19" aria-hidden="true" /></span><span><button class="inline-code" type="button" @click="selectContainer(item.code)">{{ item.code }}</button><small>{{ copy.kinds[item.kind] }}</small></span></div></td>
                        <td><span class="status-pill" :class="item.dueAt && item.dueAt < snapshot.asOf ? 'overdue' : item.status">{{ item.dueAt && item.dueAt < snapshot.asOf ? copy.overdue : copy[item.status] }}</span></td>
                        <td>{{ item.locationName }}</td>
                        <td><button type="button" class="icon-button table-action" :aria-label="copy.details + ' ' + item.code" @click="selectContainer(item.code)"><ArrowUpRight :size="18" aria-hidden="true" /></button></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p v-else class="empty-state">{{ snapshot.containers.length ? copy.noContainers : copy.emptyInventory }}</p>
                <div v-if="inventory.length" class="table-footer">
                  <span>{{ fill(copy.range, { from: firstRow + 1, to: firstRow + inventory.length, count: filters.length }) }}</span>
                  <nav v-if="lastInventoryPage > 1" class="pagination" :aria-label="copy.pagination">
                    <button class="icon-button" type="button" :aria-label="copy.prev" :disabled="inventoryPage === 1" @click="inventoryPage--"><ChevronLeft :size="19" aria-hidden="true" /></button>
                    <button class="icon-button" type="button" :aria-label="copy.next" :disabled="inventoryPage === lastInventoryPage" @click="inventoryPage++"><ChevronRight :size="19" aria-hidden="true" /></button>
                  </nav>
                </div>
              </section>

              <section class="card recent" aria-labelledby="recent-title">
                <div class="card-heading"><div><h2 id="recent-title">{{ copy.recent }}</h2><p>{{ copy.recentCopy }}</p></div></div>
                <MovementList :movements="snapshot.recent" :copy="copy" :locale="locale" @select="selectContainer" />
                <NuxtLink class="recent-link" :to="linkFor('movements')">{{ copy.viewAll }}<ArrowRight :size="16" aria-hidden="true" /></NuxtLink>
              </section>
            </div>
            <p v-else-if="loading" class="loading" role="status">{{ copy.loading }}</p>
          </template>

          <section v-else-if="section === 'movements'" class="card full-history" :aria-label="copy.movements" :aria-busy="historyLoading">
            <div v-if="historyCode" class="history-filter"><strong>{{ historyCode }}</strong><NuxtLink class="text-button" :to="linkFor('movements')">{{ copy.allContainers }}</NuxtLink></div>
            <div v-if="historyError" class="error-panel" role="alert">{{ copy.unavailable }}<button type="button" class="button secondary" @click="refreshHistory">{{ copy.retry }}</button></div>
            <p v-else-if="historyLoading" class="loading" role="status">{{ copy.loading }}</p>
            <MovementList v-else :movements="history.movements" :copy="copy" :locale="locale" @select="selectContainer" />
            <nav v-if="historyPage > 1 || history.hasNext" class="history-pagination" :aria-label="copy.pagination">
              <button type="button" class="icon-button" :aria-label="copy.prev" :disabled="historyPage === 1 || historyLoading" @click="historyPage--"><ChevronLeft :size="19" aria-hidden="true" /></button>
              <span>{{ fill(copy.page, { page: historyPage }) }}</span>
              <button type="button" class="icon-button" :aria-label="copy.next" :disabled="!history.hasNext || historyLoading" @click="historyPage++"><ChevronRight :size="19" aria-hidden="true" /></button>
            </nav>
          </section>

          <section v-else-if="snapshot" class="locations-grid" :aria-label="copy.points">
            <article v-for="where in snapshot.locations" :key="where.id" class="card location-card">
              <span class="metric-icon violet"><MapPin :size="21" aria-hidden="true" /></span>
              <h2>{{ where.name }}</h2><p>{{ where.area }}</p>
              <dl><div><dt>{{ copy.available }}</dt><dd>{{ where.available }}</dd></div><div><dt>{{ copy.out }}</dt><dd>{{ where.out }}</dd></div></dl>
              <button type="button" class="button secondary" @click="viewInventory(where.id)">{{ copy.stock }}<ArrowDownRight :size="18" aria-hidden="true" /></button>
            </article>
            <p v-if="!snapshot.locations.length" class="empty-state">{{ copy.noLocations }} <button class="text-button" type="button" @click="modal = 'location'">{{ copy.addLocation }}</button></p>
          </section>
        </template>
      </main>
    </div>

    <OperationDialog v-if="modal && session.authenticated" :mode="modal" :code="modalCode" :locale="locale" :copy="copy" :locations="snapshot?.locations ?? []" @dismiss="dismiss" @changed="changed" @history="viewHistory" @session-expired="expired" />
  </div>
</template>
