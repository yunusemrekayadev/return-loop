import { database } from '../lib/db'
import { readSnapshot } from '../lib/ledger'
import { requireOperator } from '../lib/session'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  requireOperator(event, config)
  return readSnapshot(database(config.databaseUrl))
})
