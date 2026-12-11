import { sessionState } from '../../lib/session'

export default defineEventHandler(event => sessionState(event, useRuntimeConfig(event)))
