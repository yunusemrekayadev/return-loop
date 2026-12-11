import { database } from '../lib/db'

export default defineEventHandler(async (event) => {
  const pool = database(useRuntimeConfig(event).databaseUrl)
  try {
    await pool.query('SELECT 1 FROM containers LIMIT 1')
    return { status: 'ok' }
  }
  catch {
    setResponseStatus(event, 503)
    return { status: 'unavailable' }
  }
})
