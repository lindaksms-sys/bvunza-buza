import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'

type Variant = 'primary' | 'secondary' | 'green' | 'danger' | 'ghost'
type Size = 'sm' | 'md' | 'lg'

const variants: Record<Variant, string> = {
  primary: 'bg-clay text-paper hover:bg-clay-deep',
  secondary: 'bg-paper text-ink border border-line hover:border-ink-soft',
  green: 'bg-green text-paper hover:bg-green-deep',
  danger: 'bg-paper text-red border border-red/40 hover:bg-red-soft',
  ghost: 'bg-transparent text-ink-soft hover:bg-sand hover:text-ink',
}

const sizes: Record<Size, string> = {
  sm: 'text-sm px-3 py-1.5 rounded-lg',
  md: 'text-base px-4 py-2 rounded-xl',
  lg: 'text-lg px-5 py-3 rounded-xl',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    />
  )
}

export type Tone = 'clay' | 'green' | 'amber' | 'red' | 'neutral'

const tones: Record<Tone, string> = {
  clay: 'bg-clay-soft text-clay-deep',
  green: 'bg-green-soft text-green',
  amber: 'bg-amber-soft text-amber-deep',
  red: 'bg-red-soft text-red',
  neutral: 'bg-sand text-ink-soft',
}

export function Badge({ tone = 'neutral', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-sm font-semibold leading-5 ${tones[tone]} ${className}`}>
      {children}
    </span>
  )
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-paper border border-line ${className}`}>{children}</div>
}

export function Loading({ label = 'Loading', full = false }: { label?: string; full?: boolean }) {
  return (
    <div className={`flex items-center justify-center gap-3 text-ink-soft ${full ? 'min-h-screen' : 'py-16'}`} role="status">
      <span className="h-3 w-3 rounded-full bg-clay animate-pulse-dot" aria-hidden />
      <span>{label}</span>
    </div>
  )
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-6 py-12 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {hint && <p className="mt-1 text-ink-soft">{hint}</p>}
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-2xl bg-red-soft px-5 py-4 text-red flex flex-wrap items-center gap-3" role="alert">
      <span className="font-semibold">Something went wrong.</span>
      <span className="text-ink-soft">{message}</span>
      {onRetry && (
        <Button size="sm" variant="danger" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function Modal({
  open,
  title,
  onClose,
  children,
  wide = false,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/40 p-0 sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'} rounded-t-3xl sm:rounded-3xl bg-paper p-6 shadow-xl animate-pop max-h-[92vh] overflow-y-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold mb-4">{title}</h2>
        {children}
      </div>
    </div>
  )
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  danger = true,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  body: string
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel}>
      <p className="text-ink-soft mb-6">{body}</p>
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Go back</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold text-ink-soft mb-1">{label}</span>
      {children}
      {hint && <span className="block text-sm text-ink-soft mt-1">{hint}</span>}
    </label>
  )
}

export const inputClass =
  'w-full rounded-xl border border-line bg-paper px-3 py-2 text-ink placeholder:text-ink-soft/60 focus:border-green'

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <h1 className="text-3xl font-bold leading-none">{title}</h1>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}
