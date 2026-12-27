'use server'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { checkPassword, createToken, isConfigured, SESSION_COOKIE, SESSION_SECONDS } from '@/lib/session'

export async function login(_: string | null, form: FormData): Promise<string | null> {
  if (!isConfigured()) return 'No password is set up. Stop the app and run: node start.mjs'
  if (!checkPassword(String(form.get('password') ?? ''))) return 'That password is not right. Try again.'

  const https = (await headers()).get('x-forwarded-proto')?.startsWith('https') ?? false
  ;(await cookies()).set(SESSION_COOKIE, createToken(), {
    httpOnly: true, sameSite: 'lax', secure: https, path: '/', maxAge: SESSION_SECONDS,
  })
  redirect('/admin')
}

export async function logout() {
  ;(await cookies()).delete(SESSION_COOKIE)
  redirect('/admin/login')
}
