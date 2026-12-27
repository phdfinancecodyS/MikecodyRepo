import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import * as schema from './schema.ts'

export const DEFAULT_DATABASE_URL = 'file:./data/company-factory.db'

export function connect(url = process.env.DATABASE_URL || DEFAULT_DATABASE_URL) {
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN || undefined })
  return drizzle(client, { schema })
}

export type Db = ReturnType<typeof connect>
