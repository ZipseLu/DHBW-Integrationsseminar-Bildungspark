import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import type { Arbeitsblatt } from '@/lib/api'
import { unterscheidbarerTitel } from '@/lib/arbeitsblattTitel'
import { formatDatum } from '@/lib/date'

/** FE-46: small fixes from the walkthrough on 30.11. */

const blatt = (teil: Partial<Arbeitsblatt>): Arbeitsblatt => ({
  titel: 'Güter entladen',
  berufsfeld: 'Lagerlogistik, Handel & Versand',
  stufe: 'T',
  format: 'piktogramm-mathefrei',
  sprache: 'Leichte Sprache',
  lernziel: 'Güter entladen',
  einleitung: '',
  aufgaben: [],
  woerterbuch: [],
  hinweisAnleiter: '',
  ...teil,
})

describe('formatDatum', () => {
  it('zeigt Tage und Zeitpunkte deutsch', () => {
    expect(formatDatum('2026-11-29')).toBe('29.11.2026')
    expect(formatDatum('2026-03-05T10:00:00.000Z')).toBe('05.03.2026')
  })

  it('lässt Platzhalter und leere Werte in Ruhe', () => {
    expect(formatDatum('–')).toBe('–')
    expect(formatDatum('')).toBe('')
    expect(formatDatum(undefined)).toBe('')
  })
})

describe('unterscheidbarerTitel', () => {
  it('hängt Stufe und Format an, wenn der Titel das Lernziel wiederholt', () => {
    expect(unterscheidbarerTitel(blatt({}), [blatt({})])).toBe('Güter entladen (T · Piktogramm + Mathefrei)')
  })

  it('macht gleich benannte Varianten eines Durchlaufs unterscheidbar', () => {
    const t = blatt({ titel: 'Waren annehmen', stufe: 'T', format: 'text' })
    const b = blatt({ titel: 'Waren annehmen', stufe: 'B', format: 'text' })
    expect(unterscheidbarerTitel(t, [t, b])).toBe('Waren annehmen (T · Standard-Text)')
    expect(unterscheidbarerTitel(b, [t, b])).toBe('Waren annehmen (B · Standard-Text)')
  })

  it('lässt eigene Titel unverändert und hängt nichts doppelt an', () => {
    const eigen = blatt({ titel: 'Der LKW ist da' })
    expect(unterscheidbarerTitel(eigen, [eigen])).toBe('Der LKW ist da')
    const schon = blatt({ titel: 'Güter entladen (T · Piktogramm + Mathefrei)' })
    expect(unterscheidbarerTitel(schon, [schon])).toBe('Güter entladen (T · Piktogramm + Mathefrei)')
  })

  it('bleibt innerhalb der 120 Zeichen des Backends', () => {
    const lang = blatt({ titel: 'x'.repeat(130), lernziel: 'x'.repeat(130) })
    const titel = unterscheidbarerTitel(lang, [lang])
    expect(titel.length).toBeLessThanOrEqual(120)
    expect(titel.endsWith('(T · Piktogramm + Mathefrei)')).toBe(true)
  })
})

describe('Begriffe und Anzeige', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'db_unavailable', message: 'nicht verfügbar' }), { status: 503, headers: { 'Content-Type': 'application/json' } })))
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const gehZu = (seite: string) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Hauptnavigation' })).getByRole('button', { name: new RegExp(seite) }))

  it('nennt den Filter „Berufsfeld“ und schreibt „Baustein“ aus', async () => {
    render(<App />)
    gehZu('Arbeitsblätter')
    await screen.findByRole('article', { name: 'Begleitpapiere prüfen' })
    const filter = screen.getByLabelText('Berufsfeld')
    expect(within(filter).getByRole('option', { name: 'Alle Berufsfelder' })).toBeInTheDocument()
    expect(within(screen.getByLabelText('Baustein')).getByRole('option', { name: 'Baustein 1' })).toBeInTheDocument()
    expect(screen.queryByText(/^BS\b/)).not.toBeInTheDocument()
  })

  it('zeigt Daten in den Listen deutsch', async () => {
    render(<App />)
    gehZu('Arbeitsblätter')
    const karte = await screen.findByRole('article', { name: 'Begleitpapiere prüfen' })
    expect(within(karte).getByText(/^\d{2}\.\d{2}\.\d{4}$/)).toBeInTheDocument()
    expect(within(karte).queryByText(/^\d{4}-\d{2}-\d{2}$/)).not.toBeInTheDocument()
  })

  it('nennt in der Lehrplan-Einleitung die vorhandenen Berufsfelder', async () => {
    render(<App />)
    gehZu('Lehrpläne')
    const hero = await screen.findByRole('region', { name: 'Lehrplan-Übersicht' })
    expect(hero).not.toHaveTextContent('Lager, Metall und Gastronomie')
    expect(hero).toHaveTextContent(/die Berufsfelder „.+“(, „.+“)* und „.+“/)
  })
})
