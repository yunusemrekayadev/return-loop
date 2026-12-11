import assert from 'node:assert/strict'
import test from 'node:test'
import { extractCode, matchesContainer, nextAction, type Container } from '../../shared/flow'

test('extracts normalized container codes from scanner input and localized links', () => {
  assert.equal(extractCode(' rl-0142 '), 'RL-0142')
  assert.equal(extractCode('https://returns.example/tr?container=rl-0142'), 'RL-0142')
  assert.equal(extractCode('http://localhost:4188/en?container=RL-1234567'), 'RL-1234567')
  for (const invalid of ['', 'RL-42', 'RL-13131313', 'other-0142', 'https://example.com/en', 'https://example.com/route?container=RL-0142', 'data:text/html?container=RL-0142', 'x'.repeat(513)]) {
    assert.equal(extractCode(invalid), null, invalid)
  }
})

test('only available containers can be picked up and checked-out containers returned', () => {
  assert.equal(nextAction('available'), 'pickup')
  assert.equal(nextAction('out'), 'return')
})

test('filters code, café, location, status and overdue time without mutating data', () => {
  const time = '2027-01-02T12:00:00.000Z'
  const container: Container = {
    code: 'RL-0199', kind: 'bowl', status: 'out', locationId: 'moda', locationName: 'Moda Corner',
    version: 1, dueAt: '2027-01-01T12:00:00.000Z', updatedAt: '2026-12-30T12:00:00.000Z',
  }
  assert.ok(matchesContainer(container, ' moda ', 'moda', 'overdue', time))
  assert.ok(matchesContainer(container, 'rl-0199', '', 'out', time))
  assert.ok(matchesContainer(container, '', '', '', time))
  assert.equal(matchesContainer(container, 'other', '', '', time), false)
  assert.equal(matchesContainer(container, '', 'galata', '', time), false)
  assert.equal(matchesContainer(container, '', '', 'available', time), false)
  assert.equal(matchesContainer(container, '', '', 'overdue', container.dueAt!), false)
  assert.equal(matchesContainer({ ...container, dueAt: null }, '', '', 'overdue', time), false)
})
