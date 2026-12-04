/** Kalenderwoche nach ISO 8601 (Woche beginnt Montag, KW 1 enthaelt den 4. Januar) */
export function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNumber = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNumber)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
}

/** z. B. "KW 43 · Donnerstag, 22. Oktober 2026" */
export function formatHeaderDate(date: Date): string {
  const formatted = new Intl.DateTimeFormat('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
  return `KW ${isoWeek(date)} · ${formatted}`
}

/** Heutiges Datum als YYYY-MM-DD (lokale Zeit) */
export function todayIso(date: Date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/**
 * FE-46: dates shown in German format (29.11.2026). Accepts YYYY-MM-DD or a full ISO timestamp;
 * anything else (e.g. a placeholder like "–") is returned unchanged.
 */
export function formatDatum(wert: string | null | undefined): string {
  if (!wert) return ''
  const tag = /^(\d{4})-(\d{2})-(\d{2})$/.exec(wert)
  if (tag) return `${tag[3]}.${tag[2]}.${tag[1]}`
  if (!/^\d{4}-\d{2}-\d{2}T/.test(wert)) return wert
  const datum = new Date(wert)
  if (Number.isNaN(datum.getTime())) return wert
  return datum.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}
