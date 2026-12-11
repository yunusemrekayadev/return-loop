import { codePattern, containerKinds, locationPattern, type ContainerKind } from '../../../shared/flow'
import { database } from '../../lib/db'
import { fail, readCommand } from '../../lib/http'
import { registerContainer } from '../../lib/ledger'
import { requireOperator } from '../../lib/session'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)
  requireOperator(event, config)
  const { code, kind, locationId } = await readCommand<{ code: string, kind: ContainerKind, locationId: string }>(event)
  if (typeof code !== 'string' || !codePattern.test(code) || !kind || !containerKinds.includes(kind)
    || typeof locationId !== 'string' || locationId.length > 48 || !locationPattern.test(locationId)) fail(422, 'invalid_input')
  await registerContainer(database(config.databaseUrl), code, kind, locationId)
  setResponseStatus(event, 201)
  return { code }
})
