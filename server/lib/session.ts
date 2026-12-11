import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { getCookie, type H3Event } from 'h3'
import { fail } from './http'

const lifetime = 8 * 60 * 60
export const sessionCookie = 'returnloop_session'

export interface SessionConfig {
  demoMode: boolean | string
  operatorKey: string
  secureCookies: boolean | string
}

export function enabled(value: boolean | string): boolean {
  return value === true || value === 'true'
}

function sign(expiresAt: string, key: string): string {
  return createHmac('sha256', key).update('returnloop:operator:' + expiresAt).digest('hex')
}

export function keyMatches(candidate: unknown, key: string): boolean {
  if (typeof candidate !== 'string' || candidate.length > 256 || key.length < 32) return false
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(candidate), digest(key))
}

export function issueSession(key: string, now = Date.now()): string {
  const expiresAt = String(Math.floor(now / 1000) + lifetime)
  return expiresAt + '.' + sign(expiresAt, key)
}

export function validSession(cookie: string | undefined, key: string, now = Date.now()): boolean {
  if (!cookie || key.length < 32 || !/^\d{10}\.[a-f0-9]{64}$/.test(cookie)) return false
  const [expiresAt, signature] = cookie.split('.') as [string, string]
  if (Number(expiresAt) <= Math.floor(now / 1000)) return false
  return timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(sign(expiresAt, key), 'hex'))
}

export function sessionState(event: H3Event, config: SessionConfig) {
  const demo = enabled(config.demoMode)
  return { demo, authenticated: demo || validSession(getCookie(event, sessionCookie), config.operatorKey) }
}

export function requireOperator(event: H3Event, config: SessionConfig): void {
  if (!sessionState(event, config).authenticated) fail(401, 'sign_in_required')
}

export function sessionOptions(config: SessionConfig) {
  return { httpOnly: true, sameSite: 'strict' as const, secure: enabled(config.secureCookies), maxAge: lifetime, path: '/' }
}
