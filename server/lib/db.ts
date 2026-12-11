import { Pool } from 'pg'

let pool: Pool | undefined

export function database(databaseUrl: string): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: databaseUrl || undefined,
      max: 10,
      connectionTimeoutMillis: 4000,
      statement_timeout: 8000,
    })
    pool.on('error', (error) => {
      console.error('Unexpected database connection error', { code: (error as { code?: string }).code })
    })
  }
  return pool
}
