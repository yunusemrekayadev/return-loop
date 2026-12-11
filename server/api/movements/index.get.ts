import { codePattern } from '../../../shared/flow'
import { database } from '../../lib/db'
import { fail } from '../../lib/http'
import { readMovements } from '../../lib/ledger'
import { requireOperator } from '../../lib/session'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  requireOperator(event, config)
  const query = getQuery(event)
  const page = Number(query.page ?? 1)
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) fail(422, 'invalid_input')
  if (query.code !== undefined && (typeof query.code !== 'string' || !codePattern.test(query.code))) fail(422, 'invalid_input')
  return readMovements(database(config.databaseUrl), page, query.code)
})
