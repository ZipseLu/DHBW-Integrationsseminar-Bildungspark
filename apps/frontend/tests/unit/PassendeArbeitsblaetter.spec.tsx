import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PassendeArbeitsblaetter, sortiereVorschlaege } from '@/components/PassendeArbeitsblaetter'
import { SlideOver } from '@/components/SlideOver'
import type { Arbeitsblatt, GespeichertesArbeitsblatt } from '@/lib/api'

/** FE-19: worksheets that already exist for a training module */

const BF = 'Lagerlogistik, Handel & Versand'
const AB = 'Güter annehmen und kontrollieren'
const ZIEL = 'Lieferpapiere prüfen'

function blatt(id: string, teil: Partial<GespeichertesArbeitsblatt> = {}): GespeichertesArbeitsblatt {
  return {
    id, titel: `Blatt ${id}`, berufsfeld: BF, baustein: 1, ausbildungsbaustein: AB, lernziel: 'Ware auspacken',
    stufe: 'A', format: 'text', sprache: 'Leichte Sprache', status: 'entwurf', kiGeneriert: true, favorit: false,
    elternId: null, version: 1, erstelltVon: 'C. Hager', erstelltAm: '2026-11-20T08:00:00.000Z', geaendertAm: '2026-11-20T08:00:00.000Z',
    ...teil,
  } as GespeichertesArbeitsblatt
}

const INHALT: Arbeitsblatt = {
  titel: 'Lieferschein lesen', berufsfeld: BF, stufe: 'T', format: 'text', sprache: 'Leichte Sprache', lernziel: ZIEL,
  einleitung: 'Der LKW bringt Ware.', aufgaben: [{ nr: 1, typ: 'offen', anweisung: 'Was steht auf dem Lieferschein?' }], woerterbuch: [], hinweisAnleiter: '',
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function backend(eintraege: GespeichertesArbeitsblatt[] | null, gesamt = eintraege?.length ?? 0) {
  const urls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      urls.push(url)
      if (url.startsWith('/api/arbeitsblaetter?')) return json(eintraege ? { eintraege, seite: 1, proSeite: 50, gesamt, seiten: 1 } : { fehler: 'alt' })
      return json({ arbeitsblatt: { ...blatt('b2'), inhalt: INHALT } })
    }),
  )
  return urls
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Passende Arbeitsblätter (FE-19)', () => {
  it('sortiert gleiches Lernziel, dann gewählte Stufen, dann freigegebene zuerst', () => {
    const liste = [
      blatt('a'),
      blatt('b', { stufe: 'T' }),
      blatt('c', { lernziel: ZIEL, stufe: 'B' }),
      blatt('d', { status: 'freigegeben' }),
      blatt('e', { lernziel: ZIEL, stufe: 'T' }),
    ]
    expect(sortiereVorschlaege(liste, ZIEL, ['T']).map((w) => w.id)).toEqual(['e', 'c', 'b', 'd', 'a'])
    expect(sortiereVorschlaege(liste).map((w) => w.id)).toEqual(['d', 'a', 'b', 'c', 'e'])
  })

  it('sucht nach Berufsfeld und Baustein und zeigt die drei passendsten', async () => {
    const urls = backend([blatt('b1'), blatt('b2', { lernziel: ZIEL, stufe: 'T', titel: 'Lieferschein lesen' }), blatt('b3', { status: 'freigegeben' }), blatt('b4')], 7)
    render(<PassendeArbeitsblaetter berufsfeld={BF} ausbildungsbaustein={AB} lernziel={ZIEL} stufen={['T']} />)

    const liste = await screen.findByRole('list', { name: 'Vorhandene Arbeitsblätter' })
    const query = new URLSearchParams(urls[0].split('?')[1])
    expect(query.get('berufsfeld')).toBe(BF)
    expect(query.get('ausbildungsbaustein')).toBe(AB)
    expect(query.get('proSeite')).toBe('50')

    const zeilen = within(liste).getAllByRole('listitem')
    expect(zeilen).toHaveLength(3)
    expect(zeilen[0]).toHaveTextContent('Lieferschein lesen')
    expect(zeilen[0]).toHaveTextContent('gleiches Lernziel')
    expect(zeilen[1]).toHaveTextContent('Blatt b3')
    expect(zeilen[1]).toHaveTextContent('freigegeben')
    expect(screen.getByText(/3 von 7/)).toBeInTheDocument()
  })

  it('sagt, wenn es zum Baustein noch nichts gibt', async () => {
    backend([])
    render(<PassendeArbeitsblaetter berufsfeld={BF} ausbildungsbaustein={AB} />)
    expect(await screen.findByText('Zu diesem Baustein ist noch kein Arbeitsblatt gespeichert.')).toBeInTheDocument()
  })

  it('verschwindet bei einer unbrauchbaren Antwort, statt die Seite zu stören', async () => {
    const urls = backend(null)
    const { container } = render(<PassendeArbeitsblaetter berufsfeld={BF} ausbildungsbaustein={AB} />)
    await waitFor(() => expect(urls).toHaveLength(1))
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('zeigt ein Blatt in der Vorschau; Esc schließt nur die Vorschau, nicht das Lehrplan-Fenster', async () => {
    backend([blatt('b2', { lernziel: ZIEL, titel: 'Lieferschein lesen' })])
    const schliessePanel = vi.fn()
    render(
      <SlideOver label="Lehrplan" width={680} onClose={schliessePanel}>
        <PassendeArbeitsblaetter berufsfeld={BF} ausbildungsbaustein={AB} />
      </SlideOver>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Lieferschein lesen ansehen' }))
    const vorschau = await screen.findByRole('dialog', { name: 'Lieferschein lesen' })
    expect(await within(vorschau).findByText('Was steht auf dem Lieferschein?')).toBeInTheDocument()
    expect(within(vorschau).getByRole('button', { name: '↓ Als Word herunterladen' })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Lieferschein lesen' })).not.toBeInTheDocument())
    expect(schliessePanel).not.toHaveBeenCalled()
  })
})
