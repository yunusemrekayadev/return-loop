export const containerKinds = ['bowl', 'box', 'cup'] as const
export type ContainerKind = typeof containerKinds[number]
export type ContainerStatus = 'available' | 'out'
export type Handoff = 'pickup' | 'return'
export type MovementAction = Handoff | 'registered'
export type Locale = 'tr' | 'en'
export type Section = 'overview' | 'movements' | 'locations'

export interface Location {
  id: string
  name: string
  area: string
}

export interface LocationReport extends Location {
  available: number
  out: number
}

export interface Container {
  code: string
  kind: ContainerKind
  status: ContainerStatus
  locationId: string
  locationName: string
  version: number
  dueAt: string | null
  updatedAt: string
}

export interface Movement {
  id: string
  code: string
  action: MovementAction
  locationName: string
  createdAt: string
}

export interface Snapshot {
  containers: Container[]
  locations: LocationReport[]
  recent: Movement[]
  available: number
  out: number
  returnedToday: number
  overdue: number
  asOf: string
}

export interface ContainerDetail {
  container: Container
  movements: Movement[]
  hasMore: boolean
}

export interface MovementPage {
  movements: Movement[]
  hasNext: boolean
}

export const timeZone = 'Europe/Istanbul'
export const codePattern = /^RL-[0-9]{4,7}$/
export const locationPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function extractCode(input: string): string | null {
  const value = input.trim()
  if (!value || value.length > 512) return null
  if (codePattern.test(value.toUpperCase())) return value.toUpperCase()
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || !['/en', '/tr'].includes(url.pathname)) return null
    const code = url.searchParams.get('container')?.toUpperCase()
    return code && codePattern.test(code) ? code : null
  }
  catch {
    return null
  }
}

export function nextAction(status: ContainerStatus): Handoff {
  return status === 'out' ? 'return' : 'pickup'
}

export function matchesContainer(container: Container, filter: string, scope: string, status: string, asOf: string): boolean {
  const query = filter.trim().toLocaleLowerCase()
  const matchesFilter = !query || [container.code, container.locationName].some(value => value.toLocaleLowerCase().includes(query))
  const matchesScope = !scope || container.locationId === scope
  if (!matchesFilter || !matchesScope) return false
  if (status === 'overdue') return !!container.dueAt && container.dueAt < asOf
  return !status || container.status === status
}
