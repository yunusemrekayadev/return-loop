import { fail, readCommand } from '../../lib/http'
import { enabled, issueSession, keyMatches, sessionCookie, sessionOptions } from '../../lib/session'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  const { key } = await readCommand<{ key: string }>(event)
  if (enabled(config.demoMode)) return { authenticated: true, demo: true }
  if (!keyMatches(key, config.operatorKey)) fail(401, 'wrong_key')
  setCookie(event, sessionCookie, issueSession(config.operatorKey), sessionOptions(config))
  return { authenticated: true, demo: false }
})
