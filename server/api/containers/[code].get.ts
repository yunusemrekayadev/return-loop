import { codePattern } from '../../../shared/flow'
import { database } from '../../lib/db'
import { fail } from '../../lib/http'
import { readContainer } from '../../lib/ledger'
import { requireOperator } from '../../lib/session'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  requireOperator(event, config)
  const code = getRouterParam(event, 'code')
  if (!code || !codePattern.test(code)) fail(404, 'not_found')
  return readContainer(database(config.databaseUrl), code)
})
