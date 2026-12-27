// Creates or updates the database, then adds any missing starter companies. Safe to run again.
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { connect, DEFAULT_DATABASE_URL } from '../src/db/client.ts'
import { seed } from '../src/db/seed.ts'

const url = process.env.DATABASE_URL || DEFAULT_DATABASE_URL
if (url.startsWith('file:')) mkdirSync(dirname(url.slice('file:'.length)), { recursive: true })

const db = connect(url)
await migrate(db, { migrationsFolder: './drizzle' })
const added = await seed(db)
console.log(added ? `Database ready. Added ${added} companies.` : 'Database ready.')
db.$client.close()
