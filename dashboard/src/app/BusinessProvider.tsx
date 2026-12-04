import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import type { Business, Membership } from '../lib/types'
import { useAuth } from './AuthProvider'

const STORAGE_KEY = 'bvunza.business'
const DEFAULT_SLUG = 'kwa-gogo'

type BusinessState = {
  memberships: Membership[]
  business: Business | null
  loading: boolean
  error: string | null
  select: (slug: string) => void
  reload: () => void
}

const BusinessContext = createContext<BusinessState>({
  memberships: [],
  business: null,
  loading: true,
  error: null,
  select: () => {},
  reload: () => {},
})

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

export function BusinessProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const [memberships, setMemberships] = useState<Membership[]>([])
  const [slug, setSlug] = useState<string | null>(readStored)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!session) {
      setMemberships([])
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError(null)
    void supabase
      .from('business_members')
      .select('role, business:businesses(*)')
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setError(error.message)
        } else {
          const rows = ((data ?? []) as unknown as Array<{ role: Membership['role']; business: Business | null }>)
            .filter((r) => r.business)
            .map((r) => ({ role: r.role, business: r.business as Business }))
            .sort((a, b) => a.business.name.localeCompare(b.business.name))
          setMemberships(rows)
        }
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [session, tick])

  const business = useMemo(() => {
    if (!memberships.length) return null
    const bySlug = (s: string | null) => memberships.find((m) => m.business.slug === s)?.business
    return bySlug(slug) ?? bySlug(DEFAULT_SLUG) ?? memberships[0].business
  }, [memberships, slug])

  const select = useCallback((next: string) => {
    setSlug(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* private mode: keep it in memory only */
    }
  }, [])

  const reload = useCallback(() => setTick((t) => t + 1), [])

  return (
    <BusinessContext.Provider value={{ memberships, business, loading, error, select, reload }}>
      {children}
    </BusinessContext.Provider>
  )
}

export const useBusiness = () => useContext(BusinessContext)
