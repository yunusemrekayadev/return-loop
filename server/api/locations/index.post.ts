import { locationPattern, type Location } from '../../../shared/flow'
import { database } from '../../lib/db'
import { fail, readCommand } from '../../lib/http'
import { addLocation } from '../../lib/ledger'
import { requireOperator } from '../../lib/session'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  requireOperator(event, config)
  const { id, name, area } = await readCommand<Location>(event)
  if (typeof id !== 'string' || !locationPattern.test(id) || id.length > 48
    || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80
    || typeof area !== 'string' || area.trim().length < 2 || area.trim().length > 80) fail(422, 'invalid_input')
  await addLocation(database(config.databaseUrl), { id, name: name.trim(), area: area.trim() })
  setResponseStatus(event, 201)
  return { id }
})
