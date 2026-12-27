import 'server-only'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { isValidToken, SESSION_COOKIE } from './session.ts'

/** Call at the top of every admin page and action. The proxy is only the first check. */
export async function requireAdmin() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value
  if (!isValidToken(token)) redirect('/admin/login')
}
