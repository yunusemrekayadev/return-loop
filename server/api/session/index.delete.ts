import { readCommand } from '../../lib/http'
import { enabled, sessionCookie, sessionOptions } from '../../lib/session'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  await readCommand(event)
  deleteCookie(event, sessionCookie, sessionOptions(config))
  return { authenticated: enabled(config.demoMode), demo: enabled(config.demoMode) }
})
