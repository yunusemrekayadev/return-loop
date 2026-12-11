import assert from 'node:assert/strict'
import test from 'node:test'
import { enabled, issueSession, keyMatches, sessionOptions, validSession } from '../../server/lib/session'

const key = 'temporary-operator-key-for-unit-tests'
const timestamp = Date.parse('2027-01-01T00:00:00.000Z')

test('operator keys require configured entropy length and are compared exactly', () => {
  assert.ok(keyMatches(key, key))
  assert.equal(keyMatches(key.toUpperCase(), key), false)
  assert.equal(keyMatches('short', 'short'), false)
  assert.equal(keyMatches({}, key), false)
  assert.equal(keyMatches('x'.repeat(300), key), false)
})

test('signed sessions stop working after expiry, editing the payload, or changing the key', () => {
  const session = issueSession(key, timestamp)
  assert.ok(validSession(session, key, timestamp))
  assert.equal(validSession(session, key, timestamp + 8 * 60 * 60 * 1000), false)
  assert.equal(validSession('01' + session.slice(2), key, timestamp), false)
  assert.equal(validSession(session, key + 'rotation', timestamp), false)
  assert.equal(validSession(undefined, key, timestamp), false)
})

test('only explicitly enabled environment values bypass authentication and cookies are HttpOnly', () => {
  assert.ok(enabled(true) && enabled('true'))
  assert.equal(enabled('false'), false)
  const options = sessionOptions({ demoMode: false, operatorKey: key, secureCookies: 'true' })
  assert.equal(options.secure, true)
  assert.equal(options.httpOnly, true)
  assert.equal(options.sameSite, 'strict')
})
