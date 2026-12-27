import 'server-only'
import { connect, type Db } from './client.ts'

let db: Db | undefined

/** Opens the database on first use, so a build never needs one. */
export function getDb(): Db {
  return (db ??= connect())
}
