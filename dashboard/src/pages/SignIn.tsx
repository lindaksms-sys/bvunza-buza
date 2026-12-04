import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { Button, Field, inputClass } from '../components/ui'

export function SignIn() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setError(error.message)
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      })
      if (error) setError(error.message)
      else if (!data.session) {
        setNotice('Account created. Open the confirmation link in your email, then sign in here.')
        setMode('in')
      }
    }
    setBusy(false)
  }

  return (
    <main className="min-h-screen grid place-items-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <span
            className="inline-grid h-14 w-14 place-items-center rounded-2xl bg-clay text-paper text-3xl font-extrabold"
            aria-hidden
          >
            B
          </span>
          <h1 className="mt-4 text-3xl font-bold leading-tight">Bvunza Buza</h1>
          <p className="text-ink-soft">Staff desk for orders, bookings and chats.</p>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-3xl bg-paper border border-line p-6">
          <Field label="Email">
            <input
              className={inputClass}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Password" hint={mode === 'up' ? 'At least 6 characters' : undefined}>
            <input
              className={inputClass}
              type="password"
              autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {error && (
            <p className="rounded-xl bg-red-soft text-red px-3 py-2 text-sm" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="rounded-xl bg-green-soft text-green px-3 py-2 text-sm" role="status">
              {notice}
            </p>
          )}
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
            {busy ? 'One moment' : mode === 'in' ? 'Sign in' : 'Create account'}
          </Button>
          <button
            type="button"
            className="w-full text-sm text-ink-soft underline-offset-2 hover:underline"
            onClick={() => {
              setMode(mode === 'in' ? 'up' : 'in')
              setError(null)
            }}
          >
            {mode === 'in' ? 'New here? Create an account' : 'Already have an account? Sign in'}
          </button>
        </form>
      </div>
    </main>
  )
}
