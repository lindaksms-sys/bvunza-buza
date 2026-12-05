export const HARARE = 'Africa/Harare'

export function money(n: number | string | null | undefined): string {
  const v = Number(n)
  return `$${(Number.isFinite(v) ? v : 0).toFixed(2)}`
}

const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: HARARE, hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: HARARE, weekday: 'short', day: 'numeric', month: 'short' })
const longDayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: HARARE, weekday: 'long', day: 'numeric', month: 'long' })
const keyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: HARARE, year: 'numeric', month: '2-digit', day: '2-digit' })

export const fmtTime = (iso: string | Date) => timeFmt.format(new Date(iso))
export const fmtDay = (iso: string | Date) => dayFmt.format(new Date(iso))
export const fmtLongDay = (iso: string | Date) => longDayFmt.format(new Date(iso))
export const fmtDateTime = (iso: string | Date) => `${fmtDay(iso)}, ${fmtTime(iso)}`

/** YYYY-MM-DD for the given instant, in Harare time. */
export const harareDateKey = (d: Date | string = new Date()) => keyFmt.format(new Date(d))

/** Midnight in Harare (UTC+2, no daylight saving) for today plus an offset in days. */
export function harareDayStart(offsetDays = 0): Date {
  const start = new Date(`${harareDateKey()}T00:00:00+02:00`)
  start.setUTCDate(start.getUTCDate() + offsetDays)
  return start
}

/** A service length: "45 min", "1 h", "1 h 30", "4 h". */
export function fmtDuration(min: number): string {
  const m = Math.max(0, Math.round(min))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest ? `${h} h ${String(rest).padStart(2, '0')}` : `${h} h`
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return ''
  const diff = Math.max(0, Date.now() - new Date(iso).getTime())
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h ago`
  return fmtDay(iso)
}

export function describeTool(name: string): string {
  switch (name) {
    case 'place_order':
      return 'Placed order'
    case 'book_table':
      return 'Booked table'
    case 'handoff_to_staff':
      return 'Handed to staff'
    default:
      return name
  }
}

export function describeFlag(flag: string): string {
  switch (flag) {
    case 'national_id':
      return 'ID number removed'
    case 'card_number':
      return 'Card number removed'
    case 'pin':
      return 'PIN removed'
    default:
      return flag
  }
}
