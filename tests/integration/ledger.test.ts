import assert from 'node:assert/strict'
import { randomInt, randomUUID } from 'node:crypto'
import test from 'node:test'
import type { ContainerDetail, MovementPage, Snapshot } from '../../shared/flow'

const base = process.env.RL_BASE_URL ?? 'http://127.0.0.1:4188'
const key = process.env.RL_TEST_KEY
const clientHeaders = {
  'content-type': 'application/json',
  'x-returnloop-request': '1',
}

function get(path: string, cookie?: string) {
  return fetch(base + path, { headers: cookie ? { cookie } : undefined })
}

function post(path: string, body: object, cookie?: string) {
  return fetch(base + path, {
    method: 'POST',
    headers: { ...clientHeaders, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  })
}

async function signIn() {
  if (!key) throw new Error('Set RL_TEST_KEY for a disposable authenticated test instance.')
  const login = await post('/api/session', { key })
  assert.equal(login.status, 200)
  const cookie = login.headers.get('set-cookie')
  assert.ok(cookie?.includes('HttpOnly'))
  assert.ok(cookie?.includes('SameSite=Strict'))
  return cookie.split(';')[0]!
}

async function responseCode(response: Response): Promise<string> {
  const body = await response.json() as { data: { code: string } }
  return body.data.code
}

test('inventory requires an operator, login rejects cross-site requests, and logout clears the cookie', async () => {
  assert.equal((await get('/api/health')).status, 200)
  assert.equal((await get('/api/operations')).status, 401)
  assert.equal((await post('/api/session', { key: 'wrong' })).status, 401)
  const crossSite = await fetch(base + '/api/session', {
    method: 'POST',
    headers: { ...clientHeaders, 'sec-fetch-site': 'cross-site' },
    body: JSON.stringify({ key }),
  })
  assert.equal(crossSite.status, 403)
  assert.equal(await responseCode(crossSite), 'request_origin')
  const cookie = await signIn()
  assert.equal((await get('/api/operations', cookie)).status, 200)
  const logout = await fetch(base + '/api/session', { method: 'DELETE', headers: { ...clientHeaders, cookie }, body: '{}' })
  assert.equal(logout.status, 200)
  assert.match(logout.headers.get('set-cookie') ?? '', /Max-Age=0/)
})

test('the database records one concurrent return and replays the committed request idempotently', async () => {
  const cookie = await signIn()
  const operations = await get('/api/operations', cookie)
  const fixture = await operations.json() as Snapshot
  assert.ok(fixture.locations.length >= 2, 'Seed the demo locations before API tests')
  const location = fixture.locations[0]!.id
  const second = 'test-' + randomUUID()
  const newLocation = { id: second, name: 'Test Return Café', area: 'Test District' }
  assert.equal((await post('/api/locations', newLocation, cookie)).status, 201)
  assert.equal(await responseCode(await post('/api/locations', newLocation, cookie)), 'location_taken')
  const code = 'RL-' + randomInt(1_000_000, 10_000_000)
  const registration = { code, kind: 'cup', locationId: location }
  assert.equal((await post('/api/containers', registration, cookie)).status, 201)
  assert.equal(await responseCode(await post('/api/containers', registration, cookie)), 'code_taken')

  const pickup = { code, action: 'pickup', locationId: location, version: 0, requestId: randomUUID() }
  assert.equal(await responseCode(await post('/api/movements', { ...pickup, locationId: second }, cookie)), 'wrong_location')
  assert.equal((await post('/api/movements', pickup, cookie)).status, 201)

  const returning = { code, action: 'return', locationId: second, version: 1, requestId: randomUUID() }
  const different = { ...returning, locationId: location, requestId: randomUUID() }
  const requests = [returning, different]
  const raced = await Promise.all(requests.map(body => post('/api/movements', body, cookie)))
  assert.deepEqual(raced.map(response => response.status).sort(), [201, 409])
  const winner = requests[raced.findIndex(response => response.status === 201)]!
  const loser = raced.find(response => response.status === 409)!
  assert.equal(await responseCode(loser), 'stale_container')
  const replay = await post('/api/movements', winner, cookie)
  assert.equal(replay.status, 200)
  assert.deepEqual(await replay.json(), { replayed: true, version: 2 })
  const reused = await post('/api/movements', { ...winner, action: 'pickup' }, cookie)
  assert.equal(await responseCode(reused), 'request_conflict')

  const item = await (await get('/api/containers/' + code, cookie)).json() as ContainerDetail
  assert.equal(item.container.status, 'available')
  assert.equal(item.container.locationId, winner.locationId)
  assert.equal(item.container.dueAt, null)
  assert.deepEqual(item.movements.map(entry => entry.action), ['return', 'pickup', 'registered'])
  const invalid = await get('/api/movements?page=0', cookie)
  assert.equal(invalid.status, 422)
  const history = await (await get('/api/movements?code=' + code, cookie)).json() as MovementPage
  assert.equal(history.movements.length, 3)
  assert.ok(history.movements.every(movement => movement.code === code))
})
