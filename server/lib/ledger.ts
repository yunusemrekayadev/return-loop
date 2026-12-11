import { randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import { nextAction, type Container, type ContainerDetail, type ContainerKind, type Handoff, type Location, type LocationReport, type Movement, type MovementPage, type Snapshot } from '../../shared/flow'
import { fail } from './http'

type ContainerRow = Omit<Container, 'updatedAt' | 'dueAt'> & { updatedAt: Date, dueAt: Date | null }
type MovementRow = Omit<Movement, 'createdAt'> & { createdAt: Date }
type Counts = Pick<Snapshot, 'available' | 'out' | 'overdue' | 'returnedToday'>
interface PriorMovement { containerCode: string, action: Handoff, locationId: string, version: number }

const containerColumns = `c.code, c.kind, c.status, c.location_id AS "locationId",
  l.name AS "locationName", c.updated_at AS "updatedAt", c.due_at AS "dueAt", c.version`
const movementColumns = `m.id, m.container_code AS code, m.action,
  l.name AS "locationName", m.created_at AS "createdAt"`

function containerFrom(row: ContainerRow): Container {
  return { ...row, updatedAt: row.updatedAt.toISOString(), dueAt: row.dueAt?.toISOString() ?? null }
}

function movementFrom(row: MovementRow): Movement {
  return { ...row, createdAt: row.createdAt.toISOString() }
}

async function transact<T>(pool: Pool, begin: string, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query(begin)
    const result = await work(client)
    await client.query('COMMIT')
    return result
  }
  catch (error) {
    await client.query('ROLLBACK')
    throw error
  }
  finally {
    client.release()
  }
}

export function readSnapshot(pool: Pool): Promise<Snapshot> {
  return transact(pool, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', async (client) => {
    const inventory = await client.query<ContainerRow>(
      `SELECT ${containerColumns} FROM containers c JOIN locations l ON l.id = c.location_id ORDER BY c.updated_at DESC, c.code`,
    )
    const locations = await client.query<LocationReport>(`SELECT l.id, l.name, l.area,
      count(c.code) FILTER (WHERE c.status = 'available')::integer AS available,
      count(c.code) FILTER (WHERE c.status = 'out')::integer AS out
      FROM locations l LEFT JOIN containers c ON c.location_id = l.id GROUP BY l.id ORDER BY l.name`)
    const recent = await client.query<MovementRow>(
      `SELECT ${movementColumns} FROM movements m JOIN locations l ON l.id = m.location_id ORDER BY m.created_at DESC, m.id DESC LIMIT 5`,
    )
    const counts = await client.query<Counts & { asOf: Date }>(`SELECT now() AS "asOf",
      count(*) FILTER (WHERE status = 'available')::integer AS available,
      count(*) FILTER (WHERE status = 'out')::integer AS out,
      count(*) FILTER (WHERE due_at < now())::integer AS overdue,
      (SELECT count(*)::integer FROM movements WHERE action = 'return'
         AND created_at >= (date_trunc('day', now() AT TIME ZONE 'Europe/Istanbul') AT TIME ZONE 'Europe/Istanbul')
      ) AS "returnedToday"
      FROM containers`)
    const numbers = counts.rows[0]!
    return {
      ...numbers,
      asOf: numbers.asOf.toISOString(),
      containers: inventory.rows.map(containerFrom),
      locations: locations.rows,
      recent: recent.rows.map(movementFrom),
    }
  })
}

export async function readContainer(pool: Pool, code: string): Promise<ContainerDetail> {
  return transact(pool, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', async (client) => {
    const inventory = await client.query<ContainerRow>(
      `SELECT ${containerColumns} FROM containers c JOIN locations l ON l.id = c.location_id WHERE c.code = $1`, [code],
    )
    const item = inventory.rows[0]
    if (!item) fail(404, 'not_found')
    const history = await client.query<MovementRow>(
      `SELECT ${movementColumns} FROM movements m JOIN locations l ON l.id = m.location_id WHERE m.container_code = $1 ORDER BY m.version DESC LIMIT 21`, [code],
    )
    return { container: containerFrom(item), movements: history.rows.slice(0, 20).map(movementFrom), hasMore: history.rows.length > 20 }
  })
}

export async function readMovements(pool: Pool, page: number, code?: string): Promise<MovementPage> {
  const result = await pool.query<MovementRow>(
    `SELECT ${movementColumns} FROM movements m JOIN locations l ON l.id = m.location_id
      WHERE ($2::text IS NULL OR m.container_code = $2)
      ORDER BY m.created_at DESC, m.id DESC LIMIT 31 OFFSET $1`, [(page - 1) * 30, code ?? null],
  )
  return { movements: result.rows.slice(0, 30).map(movementFrom), hasNext: result.rows.length > 30 }
}

export interface MovementInput {
  code: string
  action: Handoff
  locationId: string
  version: number
  requestId: string
}

export async function recordMovement(pool: Pool, input: MovementInput) {
  return transact(pool, 'BEGIN', async (client) => {
    // Keep repeat requests serialized even when two clients use the same key for different containers.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [input.requestId])
    const prior = await client.query<PriorMovement>(
      `SELECT container_code AS "containerCode", action, location_id AS "locationId", version FROM movements WHERE id = $1`, [input.requestId],
    )
    const recorded = prior.rows[0]
    if (recorded) {
      if (recorded.containerCode !== input.code || recorded.action !== input.action
        || recorded.locationId !== input.locationId || recorded.version !== input.version + 1) fail(409, 'request_conflict')
      return { replayed: true, version: recorded.version }
    }

    const result = await client.query<Pick<Container, 'status' | 'locationId' | 'version'>>(
      'SELECT status, location_id AS "locationId", version FROM containers WHERE code = $1 FOR UPDATE', [input.code],
    )
    const current = result.rows[0]
    if (!current) fail(404, 'not_found')
    if (current.version !== input.version || nextAction(current.status) !== input.action) fail(409, 'stale_container')
    if (input.action === 'pickup' && current.locationId !== input.locationId) fail(409, 'wrong_location')
    const location = await client.query('SELECT 1 FROM locations WHERE id = $1', [input.locationId])
    if (!location.rowCount) fail(422, 'unknown_location')

    const status = input.action === 'pickup' ? 'out' : 'available'
    const version = current.version + 1
    await client.query(
      `WITH changed AS (
        UPDATE containers SET status = $2, location_id = $3, version = $4, updated_at = statement_timestamp(),
          due_at = CASE WHEN $2 = 'out' THEN statement_timestamp() + interval '48 hours' END
        WHERE code = $1 RETURNING updated_at
      )
      INSERT INTO movements (id, container_code, location_id, action, version, created_at)
      SELECT $5, $1, $3, $6, $4, updated_at FROM changed`,
      [input.code, status, input.locationId, version, input.requestId, input.action],
    )
    return { replayed: false, version }
  })
}

export async function registerContainer(pool: Pool, code: string, kind: ContainerKind, locationId: string): Promise<void> {
  return transact(pool, 'BEGIN', async (client) => {
    const location = await client.query('SELECT 1 FROM locations WHERE id = $1', [locationId])
    if (!location.rowCount) fail(422, 'unknown_location')
    const inserted = await client.query(
      'INSERT INTO containers (code, kind, location_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING code',
      [code, kind, locationId],
    )
    if (!inserted.rowCount) fail(409, 'code_taken')
    await client.query(
      "INSERT INTO movements (id, container_code, location_id, action, version) VALUES ($1, $2, $3, 'registered', 0)",
      [randomUUID(), code, locationId],
    )
  })
}

export async function addLocation(pool: Pool, location: Location): Promise<void> {
  const inserted = await pool.query('INSERT INTO locations (id, name, area) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING id',
    [location.id, location.name, location.area])
  if (!inserted.rowCount) fail(409, 'location_taken')
}
