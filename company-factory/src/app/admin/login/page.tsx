'use client'
import { useActionState } from 'react'
import { login } from '../actions'

export default function LoginPage() {
  const [error, action, pending] = useActionState(login, null)
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5">
      <h1 className="text-3xl font-bold tracking-tight">Company Factory</h1>
      <form action={action} className="mt-6 grid gap-3">
        <label htmlFor="password" className="font-medium">Password</label>
        <input
          id="password" name="password" type="password" autoComplete="current-password" required autoFocus
          aria-describedby={error ? 'login-error' : undefined}
          className="rounded-md border border-soft bg-white px-3 py-3 text-base"
        />
        {error && <p id="login-error" role="alert" className="text-stop">{error}</p>}
        <button disabled={pending} className="rounded-md bg-ink px-4 py-3 font-semibold text-white disabled:opacity-60">
          {pending ? 'Signing in' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}
