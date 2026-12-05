import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useBusiness } from '../app/BusinessProvider'
import { useRealtime, applyChange } from '../lib/realtime'
import { fmtDuration, money } from '../lib/format'
import { isSalon, type MenuItem } from '../lib/types'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorBox, Field, Loading, Modal, PageTitle, inputClass } from '../components/ui'

type Draft = {
  category: string
  name: string
  name_sn: string
  name_nd: string
  description: string
  price_usd: string
  tags: string
  available: boolean
  sort: string
  duration_min: string
}

const emptyDraft: Draft = { category: '', name: '', name_sn: '', name_nd: '', description: '', price_usd: '', tags: '', available: true, sort: '0', duration_min: '' }

function toDraft(m: MenuItem): Draft {
  return {
    category: m.category,
    name: m.name,
    name_sn: m.name_sn ?? '',
    name_nd: m.name_nd ?? '',
    description: m.description ?? '',
    price_usd: String(Number(m.price_usd)),
    tags: (m.tags ?? []).join(', '),
    available: m.available,
    sort: String(m.sort ?? 0),
    duration_min: String(m.duration_min ?? ''),
  }
}

export function Menu() {
  const { business } = useBusiness()
  const [items, setItems] = useState<MenuItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!business) return
    setLoading(true)
    setError(null)
    const { data, error } = await supabase.from('menu_items').select('*').eq('business_id', business.id).order('category').order('sort').order('name')
    if (error) setError(error.message)
    else setItems((data ?? []) as MenuItem[])
    setLoading(false)
  }, [business])

  useEffect(() => {
    void load()
  }, [load])

  useRealtime<MenuItem>('menu_items', business?.id, (payload) => {
    setItems((prev) => applyChange(prev, payload))
  })

  const toggle = async (m: MenuItem) => {
    const available = !m.available
    setItems((prev) => prev.map((x) => (x.id === m.id ? { ...x, available } : x)))
    const { error } = await supabase.from('menu_items').update({ available }).eq('id', m.id)
    if (error) {
      setError(error.message)
      void load()
    }
  }

  const groups = useMemo(() => {
    const map = new Map<string, MenuItem[]>()
    for (const m of items) {
      if (!map.has(m.category)) map.set(m.category, [])
      map.get(m.category)!.push(m)
    }
    for (const list of map.values()) list.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name))
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [items])

  const categories = useMemo(() => [...new Set(items.map((m) => m.category))], [items])

  if (!business) return null

  const salon = isSalon(business)
  const soldOut = items.filter((m) => !m.available).length

  return (
    <div>
      <PageTitle title={salon ? 'Services' : 'Menu'}>
        {soldOut > 0 && <Badge tone="red">{salon ? `${soldOut} unavailable` : `${soldOut} sold out`}</Badge>}
        <Button variant="primary" onClick={() => setEditing({ id: null, draft: { ...emptyDraft, category: categories[0] ?? '' } })}>
          {salon ? 'Add service' : 'Add item'}
        </Button>
      </PageTitle>
      <p className="text-ink-soft mb-5 -mt-2">
        {salon
          ? 'The AI reads this list live. Mark a service unavailable and it stops offering it straight away.'
          : 'The AI reads this list live. Mark something sold out and it stops offering it straight away.'}
      </p>

      {error && (
        <div className="mb-4">
          <ErrorBox message={error} onRetry={load} />
        </div>
      )}

      {loading && !items.length ? (
        <Loading label="Loading the menu" />
      ) : items.length === 0 ? (
        <EmptyState
          title={salon ? 'No services yet' : 'The menu is empty'}
          hint={salon ? 'Add your first service so the AI has something to book.' : 'Add your first item so the AI has something to offer.'}
        />
      ) : (
        <div className="space-y-8">
          {groups.map(([category, list]) => (
            <section key={category} aria-label={category}>
              <h2 className="text-xl font-bold mb-3">{category}</h2>
              <div className="rounded-2xl bg-paper border border-line divide-y divide-line">
                {list.map((m) => (
                  <div key={m.id} className={`flex flex-wrap items-center gap-3 p-3 sm:p-4 ${m.available ? '' : 'bg-sand/50'}`}>
                    <div className="min-w-0 flex-1">
                      <p className={`font-semibold text-lg ${m.available ? '' : 'line-through text-ink-soft'}`}>{m.name}</p>
                      {(m.name_sn || m.name_nd) && (
                        <p className="text-ink-soft text-sm">
                          {m.name_sn && <span>Shona: {m.name_sn}</span>}
                          {m.name_sn && m.name_nd && <span> · </span>}
                          {m.name_nd && <span>Ndebele: {m.name_nd}</span>}
                        </p>
                      )}
                      {m.description && <p className="text-sm text-ink-soft mt-0.5">{m.description}</p>}
                      {(m.tags ?? []).length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {(m.tags ?? []).map((t) => (
                            <Badge key={t} tone="neutral">
                              {t}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                    <p className="text-xl font-bold tabular-nums">
                      {money(m.price_usd)}
                      {salon && m.duration_min != null && <span className="ml-2 text-sm font-semibold text-ink-soft">{fmtDuration(m.duration_min)}</span>}
                    </p>
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                      <input type="checkbox" className="sr-only" checked={m.available} onChange={() => toggle(m)} />
                      <span
                        aria-hidden
                        className={`relative h-7 w-12 rounded-full transition-colors ${m.available ? 'bg-green' : 'bg-ink-soft/40'}`}
                      >
                        <span className={`absolute top-1 h-5 w-5 rounded-full bg-paper transition-transform ${m.available ? 'translate-x-6' : 'translate-x-1'}`} />
                      </span>
                      <span className={`text-sm font-semibold w-20 ${m.available ? 'text-green' : 'text-red'}`}>
                        {m.available ? 'Available' : salon ? 'Unavailable' : 'Sold out'}
                      </span>
                    </label>
                    <div className="flex gap-1">
                      <Button size="sm" onClick={() => setEditing({ id: m.id, draft: toDraft(m) })}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setDeleteId(m.id)}>
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {editing && (
        <ItemForm
          key={editing.id ?? 'new'}
          title={editing.id ? (salon ? 'Edit service' : 'Edit item') : salon ? 'Add service' : 'Add item'}
          initial={editing.draft}
          categories={categories}
          salon={salon}
          onClose={() => setEditing(null)}
          onSave={async (d) => {
            const row = {
              business_id: business.id,
              category: d.category.trim(),
              name: d.name.trim(),
              name_sn: d.name_sn.trim() || null,
              name_nd: d.name_nd.trim() || null,
              description: d.description.trim() || null,
              price_usd: Number(d.price_usd),
              tags: d.tags.split(',').map((t) => t.trim()).filter(Boolean),
              available: d.available,
              sort: Number(d.sort) || 0,
              duration_min: d.duration_min.trim() === '' ? null : Number(d.duration_min),
            }
            const q = editing.id ? supabase.from('menu_items').update(row).eq('id', editing.id) : supabase.from('menu_items').insert(row)
            const { error } = await q
            if (error) return error.message
            setEditing(null)
            void load()
            return null
          }}
        />
      )}

      <ConfirmDialog
        open={deleteId !== null}
        title={`Delete ${items.find((m) => m.id === deleteId)?.name ?? (salon ? 'this service' : 'this item')}?`}
        body={
          salon
            ? 'It disappears from the services list and the AI stops offering it. Past appointments keep their service names.'
            : 'It disappears from the menu and the AI stops offering it. Past orders keep their item names.'
        }
        confirmLabel={salon ? 'Delete service' : 'Delete item'}
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          const id = deleteId
          setDeleteId(null)
          if (!id) return
          setItems((prev) => prev.filter((m) => m.id !== id))
          const { error } = await supabase.from('menu_items').delete().eq('id', id)
          if (error) {
            setError(error.message)
            void load()
          }
        }}
      />
    </div>
  )
}

function ItemForm({
  title,
  initial,
  categories,
  salon,
  onClose,
  onSave,
}: {
  title: string
  initial: Draft
  categories: string[]
  salon: boolean
  onClose: () => void
  onSave: (d: Draft) => Promise<string | null>
}) {
  const [d, setD] = useState<Draft>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((prev) => ({ ...prev, [k]: v }))

  const price = Number(d.price_usd)
  const problems: string[] = []
  if (!d.name.trim()) problems.push('Name is required')
  if (!d.category.trim()) problems.push('Category is required')
  if (d.price_usd.trim() === '' || !Number.isFinite(price) || price < 0) problems.push('Price must be 0 or more')
  const duration = Number(d.duration_min)
  if (salon && (d.duration_min.trim() === '' || !Number.isFinite(duration) || duration < 15)) problems.push('Duration must be 15 minutes or more')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (problems.length) return
    setBusy(true)
    setError(null)
    const err = await onSave(d)
    if (err) setError(err)
    setBusy(false)
  }

  return (
    <Modal open title={title} onClose={onClose} wide>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Name (English)">
          <input className={inputClass} value={d.name} onChange={(e) => set('name', e.target.value)} required autoFocus />
        </Field>
        <Field label="Category">
          <input className={inputClass} list="menu-categories" value={d.category} onChange={(e) => set('category', e.target.value)} required />
          <datalist id="menu-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Shona name">
          <input className={inputClass} value={d.name_sn} onChange={(e) => set('name_sn', e.target.value)} />
        </Field>
        <Field label="Ndebele name">
          <input className={inputClass} value={d.name_nd} onChange={(e) => set('name_nd', e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Description">
            <textarea className={inputClass} rows={2} value={d.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
        </div>
        <Field label="Price (USD)">
          <input className={inputClass} type="number" min={0} step="0.01" inputMode="decimal" value={d.price_usd} onChange={(e) => set('price_usd', e.target.value)} required />
        </Field>
        {salon && (
          <Field label="Takes (minutes)" hint="How long the stylist is busy, for example 90">
            <input className={inputClass} type="number" min={15} step={15} inputMode="numeric" value={d.duration_min} onChange={(e) => set('duration_min', e.target.value)} required />
          </Field>
        )}
        <Field label="Sort order" hint="Lower numbers show first">
          <input className={inputClass} type="number" step="1" value={d.sort} onChange={(e) => set('sort', e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Tags" hint="Comma separated, for example: vegetarian, spicy, contains nuts">
            <input className={inputClass} value={d.tags} onChange={(e) => set('tags', e.target.value)} />
          </Field>
        </div>
        <label className="sm:col-span-2 inline-flex items-center gap-2">
          <input type="checkbox" checked={d.available} onChange={(e) => set('available', e.target.checked)} className="h-5 w-5 accent-green" />
          <span className="font-semibold">{salon ? 'Available to book' : 'Available to order'}</span>
        </label>
        {(error || problems.length > 0) && (
          <p className="sm:col-span-2 rounded-xl bg-red-soft text-red px-3 py-2 text-sm" role="alert">
            {error ?? problems.join('. ')}
          </p>
        )}
        <div className="sm:col-span-2 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || problems.length > 0}>
            {busy ? 'Saving' : salon ? 'Save service' : 'Save item'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
