import { NextResponse, type NextRequest } from 'next/server'
import { isValidToken, SESSION_COOKIE } from './lib/session.ts'

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (pathname === '/admin/login' || isValidToken(request.cookies.get(SESSION_COOKIE)?.value)) {
    return NextResponse.next()
  }
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Sign in first' }, { status: 401 })
  }
  return NextResponse.redirect(new URL('/admin/login', request.url))
}

export const config = { matcher: ['/admin/:path*', '/api/admin/:path*'] }
