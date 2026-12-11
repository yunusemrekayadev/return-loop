import { codePattern, locationPattern, uuidPattern } from '../../../shared/flow'
import { database } from '../../lib/db'
import { fail, readCommand } from '../../lib/http'
import { recordMovement, type MovementInput } from '../../lib/ledger'
import { requireOperator } from '../../lib/session'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  requireOperator(event, config)
  const { code, action, locationId, version, requestId } = await readCommand<MovementInput>(event)
  if (typeof code !== 'string' || !codePattern.test(code) || (action !== 'pickup' && action !== 'return')
    || typeof locationId !== 'string' || locationId.length > 48 || !locationPattern.test(locationId)
    || typeof version !== 'number' || !Number.isInteger(version) || version < 0 || version >= 2147483647
    || typeof requestId !== 'string' || !uuidPattern.test(requestId)) fail(422, 'invalid_input')
  const result = await recordMovement(database(config.databaseUrl), { code, action, locationId, version, requestId: requestId.toLowerCase() })
  setResponseStatus(event, result.replayed ? 200 : 201)
  return result
})
