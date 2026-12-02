import { formatOption } from '@/data/constants'
import type { Arbeitsblatt } from '@/lib/api'

/** Maximum title length accepted by the backend (schema: text(120)) */
const MAX_TITEL = 120

const normal = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()

/**
 * FE-46: KI worksheets were often named exactly like their Lernziel, and all variants of one run
 * had the same title – in the list and in "Schon vorhandene Arbeitsblätter" they could not be told apart.
 * If the title repeats the Lernziel or another variant of the same run, stage and format are appended:
 * "Güter entladen (T · Piktogramm + Mathefrei)". Distinct titles stay as they are.
 */
export function unterscheidbarerTitel(worksheet: Arbeitsblatt, alleVarianten: readonly Arbeitsblatt[]): string {
  const basis = worksheet.titel.trim() || worksheet.lernziel.trim()
  const zusatz = ` (${worksheet.stufe} · ${formatOption(worksheet.format).label})`
  if (basis.endsWith(zusatz)) return basis

  const gleicheTitel = alleVarianten.filter((w) => normal(w.titel || w.lernziel) === normal(basis)).length
  const wieLernziel = worksheet.lernziel.trim() !== '' && normal(basis) === normal(worksheet.lernziel)
  if (gleicheTitel < 2 && !wieLernziel) return basis

  const platz = MAX_TITEL - zusatz.length
  const gekuerzt = basis.length > platz ? `${basis.slice(0, platz - 1).trimEnd()}…` : basis
  return `${gekuerzt}${zusatz}`
}
