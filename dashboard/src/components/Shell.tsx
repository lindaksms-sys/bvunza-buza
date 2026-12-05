import { useEffect, useState } from 'react'
import { NavLink, Outlet, useSearchParams } from 'react-router'
import { supabase } from '../lib/supabase'
import { primeChime } from '../lib/chime'
import { useAuth } from '../app/AuthProvider'
import { useBusiness } from '../app/BusinessProvider'
import { Button, ErrorBox, Loading } from './ui'
import { isSalon, type AuditRow, type Business } from '../lib/types'

type NavEntry = { to: string; label: string; end?: boolean }

/** A salon books appointments and sells services; a restaurant takes orders and sells dishes. */
function navFor(b: Business): NavEntry[] {
  if (isSalon(b)) {
    return [
      { to: '/bookings', label: 'Appointments' },
      { to: '/inbox', label: 'Inbox' },
      { to: '/menu', label: 'Services' },
      { to: '/safety', label: 'Safety log' },
    ]
  }
  return [
    { to: '/', label: 'Orders', end: true },
    { to: '/bookings', label: 'Bookings' },
    { to: '/inbox', label: 'Inbox' },
    { to: '/menu', label: 'Menu' },
    { to: '/safety', label: 'Safety log' },
  ]
}

type AiState = { tone: 'green' | 'red' | 'neutral'; label: string; detail: string }

function useAiStatus(businessId: string | undefined, active: boolean | undefined): AiState {
  const [last, setLast] = useState<AuditRow | null | undefined>(undefined)

  useEffect(() => {
    if (!businessId) return
    let stop = false
    const load = async () => {
      const { data } = await supabase
        .from('ai_audit')
        .select('*')
        .eq('business_id', businessId)
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (!stop) setLast((data as AuditRow | null) ?? null)
    }
    void load()
    const t = setInterval(load, 30_000)
    return () => {
      stop = true
      clearInterval(t)
    }
  }, [businessId])

  if (active === false) return { tone: 'neutral', label: 'AI paused', detail: 'This business is marked inactive' }
  if (last === undefined) return { tone: 'neutral', label: 'AI', detail: 'Checking' }
  if (last && last.ok === false && Date.now() - new Date(last.created_at).getTime() < 10 * 60_000) {
    return { tone: 'red', label: 'AI error', detail: last.error ?? 'The last reply failed' }
  }
  const detail = last?.latency_ms ? `Last reply took ${(last.latency_ms / 1000).toFixed(1)} s` : 'No chats yet'
  return { tone: 'green', label: 'AI on', detail }
}

const dotColour = { green: 'bg-green', red: 'bg-red', neutral: 'bg-ink-soft/50' }

export function Shell() {
  const { session } = useAuth()
  const { memberships, business, loading, error, select, reload } = useBusiness()
  const [params] = useSearchParams()
  const kitchen = params.get('kitchen') === '1'
  const ai = useAiStatus(business?.id, business?.active)

  useEffect(() => {
    const prime = () => primeChime()
    window.addEventListener('pointerdown', prime, { once: true })
    window.addEventListener('keydown', prime, { once: true })
    return () => {
      window.removeEventListener('pointerdown', prime)
      window.removeEventListener('keydown', prime)
    }
  }, [])

  useEffect(() => {
    document.title = business ? `${business.name} | Bvunza Buza` : 'Bvunza Buza'
  }, [business])

  if (loading) return <Loading label="Loading your businesses" full />

  if (error) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <ErrorBox message={error} onRetry={reload} />
      </main>
    )
  }

  if (!business) {
    const email = session?.user.email ?? 'your@email'
    const sql = [
      'insert into business_members (business_id, user_id, role)',
      "select b.id, u.id, 'owner' from businesses b, auth.users u",
      `where u.email = '${email}'`,
      'on conflict do nothing;',
    ].join('\n')
    return (
      <main className="mx-auto max-w-2xl p-6 space-y-4">
        <h1 className="text-3xl font-bold">Welcome to Bvunza Buza</h1>
        <p className="text-ink-soft">
          Your account isn't linked to a business yet. Run this once in the Supabase SQL editor, then press Check again.
        </p>
        <pre className="rounded-2xl bg-ink text-cream p-4 text-sm overflow-x-auto whitespace-pre-wrap">{sql}</pre>
        <div className="flex gap-2">
          <Button variant="primary" onClick={reload}>
            Check again
          </Button>
          <Button onClick={() => supabase.auth.signOut()}>Sign out</Button>
        </div>
      </main>
    )
  }

  return (
    <div className="min-h-screen flex flex-col">
      {!kitchen && (
        <header className="border-b border-line bg-paper/80 backdrop-blur sticky top-0 z-30">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="flex items-center gap-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="h-9 w-9 shrink-0 rounded-xl bg-clay text-paper grid place-items-center font-extrabold text-lg"
                  aria-hidden
                >
                  B
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-ink-soft leading-none">Bvunza Buza</p>
                  {memberships.length > 1 ? (
                    <select
                      aria-label="Switch business"
                      className="mt-0.5 -ml-1 bg-transparent font-bold text-lg truncate max-w-[60vw] rounded-md px-1"
                      value={business.slug}
                      onChange={(e) => select(e.target.value)}
                    >
                      {memberships.map((m) => (
                        <option key={m.business.id} value={m.business.slug}>
                          {m.business.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="font-bold text-lg truncate">{business.name}</p>
                  )}
                </div>
              </div>
              <div className="ml-auto flex items-center gap-3">
                <span className="inline-flex items-center gap-2 text-sm font-semibold" title={ai.detail}>
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${dotColour[ai.tone]} ${ai.tone === 'green' ? 'animate-pulse-dot' : ''}`}
                    aria-hidden
                  />
                  {ai.label}
                </span>
                <Button size="sm" variant="ghost" onClick={() => supabase.auth.signOut()}>
                  Sign out
                </Button>
              </div>
            </div>
            <nav className="flex gap-1 overflow-x-auto -mb-px" aria-label="Sections">
              {navFor(business).map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) =>
                    `whitespace-nowrap px-3 py-2 font-semibold border-b-[3px] transition-colors ${
                      isActive ? 'border-clay text-clay-deep' : 'border-transparent text-ink-soft hover:text-ink'
                    }`
                  }
                >
                  {n.label}
                </NavLink>
              ))}
            </nav>
          </div>
        </header>
      )}
      <main className={`flex-1 ${kitchen ? 'p-4 sm:p-6' : 'mx-auto w-full max-w-7xl p-4 sm:p-6'}`}>
        <Outlet />
      </main>
    </div>
  )
}
