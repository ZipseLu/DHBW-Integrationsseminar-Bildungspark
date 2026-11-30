import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Arbeitsblatt } from '@/lib/api'
import { bereinige, istGeaendert, pruefeEntwurf, teilePaar, zumBearbeiten, zuWenigeAufgaben } from '@/lib/arbeitsblattBearbeiten'
import { WorksheetEditor } from '@/pages/arbeitsblaetter/WorksheetEditor'

/**
 * FE-26: answer options, order steps and matching pairs can be changed in the editor.
 * The API format stays a string array, pairs as "left | right".
 */

const ID = '22222222-2222-4222-8222-222222222222'

const INHALT: Arbeitsblatt = {
  titel: 'Ware einlagern',
  berufsfeld: 'Lagerlogistik, Handel & Versand',
  stufe: 'A',
  format: 'text',
  sprache: 'Leichte Sprache',
  lernziel: 'Güter einlagern',
  einleitung: 'Ware kommt ins Regal.',
  aufgaben: [
    { nr: 1, typ: 'ankreuzen', anweisung: 'Kreuze an.', optionen: ['Ja', 'Nein'], loesung: 'Ja' },
    { nr: 2, typ: 'reihenfolge', anweisung: 'Bringe in die Reihenfolge.', optionen: ['Ware einräumen', 'Etikett lesen'], loesung: '2, 1' },
    { nr: 3, typ: 'zuordnen', anweisung: 'Verbinde.', optionen: ['LKW | Bringt Ware', 'Regal | Lagerplatz'] },
    { nr: 4, typ: 'offen', anweisung: 'Was fällt dir auf?' },
  ],
  woerterbuch: [],
  hinweisAnleiter: '',
}

const kopie = (): Arbeitsblatt => JSON.parse(JSON.stringify(INHALT)) as Arbeitsblatt
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function backend() {
  const patches: { worksheet: Arbeitsblatt }[] = []
  let version = 1
  let inhalt = kopie()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body)) as { worksheet: Arbeitsblatt }
        patches.push(body)
        inhalt = body.worksheet
        version += 1
      }
      return json({ arbeitsblatt: { id: ID, version, status: 'entwurf', inhalt } })
    }),
  )
  return patches
}

async function editor() {
  render(<WorksheetEditor backendId={ID} autor="C. Hager" onSaved={() => {}} />)
  await screen.findByRole('form', { name: 'Arbeitsblatt bearbeiten' })
}

const speichern = () => fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Antwortmöglichkeiten prüfen und bereinigen (FE-26)', () => {
  it('verlangt mindestens zwei Einträge, keine leeren und vollständige Paare', () => {
    const w = kopie()
    w.aufgaben[0].optionen = ['Ja']
    w.aufgaben[1].optionen = ['Ware einräumen', '  ']
    w.aufgaben[2].optionen = ['LKW|', '|Lagerplatz']
    expect(pruefeEntwurf(w)).toEqual([
      'Aufgabe 1 braucht mindestens 2 Antwortmöglichkeiten.',
      'Schritt 2 von Aufgabe 2 darf nicht leer sein.',
      'Paar 1 von Aufgabe 3 braucht eine linke und eine rechte Seite.',
      'Paar 2 von Aufgabe 3 braucht eine linke und eine rechte Seite.',
    ])
  })

  it('begrenzt Anzahl und Länge wie das Backend', () => {
    const w = kopie()
    w.aufgaben[0].optionen = Array.from({ length: 11 }, (_, i) => `Option ${i + 1}`)
    w.aufgaben[1].optionen = ['x'.repeat(201), 'kurz']
    expect(pruefeEntwurf(w)).toEqual(['Aufgabe 1 hat zu viele Antwortmöglichkeiten (höchstens 10).', 'Schritt 1 von Aufgabe 2 ist zu lang (höchstens 200 Zeichen).'])
    expect(pruefeEntwurf(kopie())).toEqual([])
  })

  it('teilt Paare zum Bearbeiten und schreibt sie im API-Format zurück', () => {
    expect(teilePaar('LKW | Bringt Ware')).toEqual(['LKW ', ' Bringt Ware'])
    expect(teilePaar('nur links')).toEqual(['nur links', ''])
    const bearbeitbar = zumBearbeiten(INHALT)
    expect(bearbeitbar.aufgaben[2].optionen).toEqual(['LKW|Bringt Ware', 'Regal|Lagerplatz'])
    expect(istGeaendert(INHALT, bearbeitbar)).toBe(false)
    expect(bereinige(bearbeitbar).aufgaben[2].optionen).toEqual(['LKW | Bringt Ware', 'Regal | Lagerplatz'])
    expect(bereinige({ ...INHALT, aufgaben: [{ ...INHALT.aufgaben[0], optionen: ['  Ja ', 'Nein  '] }] }).aufgaben[0].optionen).toEqual(['Ja', 'Nein'])
  })
})

describe('Antwortmöglichkeiten im Editor (FE-26)', () => {
  it('zeigt Felder nur für Aufgaben mit Antwortmöglichkeiten, Paare in zwei Feldern', async () => {
    backend()
    await editor()
    expect(screen.getByLabelText('Antwortmöglichkeit 1, Aufgabe 1')).toHaveValue('Ja')
    expect(screen.getByLabelText('Schritt 2, Aufgabe 2')).toHaveValue('Etikett lesen')
    expect(screen.getByLabelText('Paar 1 links, Aufgabe 3')).toHaveValue('LKW')
    expect(screen.getByLabelText('Paar 1 rechts, Aufgabe 3')).toHaveValue('Bringt Ware')
    expect(screen.queryByRole('button', { name: /zu Aufgabe 4 hinzufügen/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Änderungen speichern' })).toBeDisabled()
  })

  it('ändert, ergänzt und entfernt Einträge und speichert sie im API-Format', async () => {
    const patches = backend()
    await editor()

    fireEvent.change(screen.getByLabelText('Antwortmöglichkeit 2, Aufgabe 1'), { target: { value: 'Nein, nie' } })
    fireEvent.click(screen.getByRole('button', { name: 'Antwortmöglichkeit zu Aufgabe 1 hinzufügen' }))
    const neu = screen.getByLabelText('Antwortmöglichkeit 3, Aufgabe 1')
    await waitFor(() => expect(neu).toHaveFocus())
    fireEvent.change(neu, { target: { value: 'Vielleicht' } })

    fireEvent.click(screen.getByRole('button', { name: 'Schritt 1 von Aufgabe 2 entfernen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Schritt zu Aufgabe 2 hinzufügen' }))
    fireEvent.change(screen.getByLabelText('Schritt 2, Aufgabe 2'), { target: { value: 'Ware ins Regal legen' } })

    fireEvent.click(screen.getByRole('button', { name: 'Paar zu Aufgabe 3 hinzufügen' }))
    fireEvent.change(screen.getByLabelText('Paar 3 links, Aufgabe 3'), { target: { value: 'Hubwagen' } })
    // "|" would split the pair, so it becomes "/"
    fireEvent.change(screen.getByLabelText('Paar 3 rechts, Aufgabe 3'), { target: { value: 'Fährt Paletten | Gitterboxen' } })
    expect(screen.getByLabelText('Paar 3 rechts, Aufgabe 3')).toHaveValue('Fährt Paletten / Gitterboxen')

    speichern()
    await waitFor(() => expect(patches).toHaveLength(1))
    const [a1, a2, a3, a4] = patches[0].worksheet.aufgaben
    expect(a1.optionen).toEqual(['Ja', 'Nein, nie', 'Vielleicht'])
    expect(a2.optionen).toEqual(['Etikett lesen', 'Ware ins Regal legen'])
    expect(a3.optionen).toEqual(['LKW | Bringt Ware', 'Regal | Lagerplatz', 'Hubwagen | Fährt Paletten / Gitterboxen'])
    expect(a4.optionen).toBeUndefined()
    expect(await screen.findByText('✓ Gespeichert als Version 2')).toBeInTheDocument()
  })

  it('speichert nicht, solange Einträge fehlen, und sagt warum', async () => {
    const patches = backend()
    await editor()
    fireEvent.click(screen.getByRole('button', { name: 'Antwortmöglichkeit 2 von Aufgabe 1 entfernen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Paar zu Aufgabe 3 hinzufügen' }))
    fireEvent.change(screen.getByLabelText('Paar 3 links, Aufgabe 3'), { target: { value: 'Hubwagen' } })

    speichern()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Aufgabe 1 braucht mindestens 2 Antwortmöglichkeiten.')
    expect(alert).toHaveTextContent('Paar 3 von Aufgabe 3 braucht eine linke und eine rechte Seite.')
    expect(patches).toHaveLength(0)
  })

  it('erlaubt höchstens zehn Einträge', async () => {
    backend()
    await editor()
    const plus = screen.getByRole('button', { name: 'Antwortmöglichkeit zu Aufgabe 1 hinzufügen' })
    for (let i = 0; i < 8; i++) fireEvent.click(plus)
    expect(screen.getByLabelText('Antwortmöglichkeit 10, Aufgabe 1')).toBeInTheDocument()
    expect(plus).toBeDisabled()
  })
})

describe('Aufgaben entfernen (FE-26)', () => {
  it('nennt zu wenige Aufgaben für die Stufe', () => {
    expect(zuWenigeAufgaben(INHALT)).toBeNull()
    expect(zuWenigeAufgaben({ ...INHALT, aufgaben: INHALT.aufgaben.slice(0, 1) })).toBe('Das Blatt hat nur 1 Aufgabe, für Stufe A sind 4 bis 5 vorgesehen.')
    expect(zuWenigeAufgaben({ ...INHALT, stufe: 'B', aufgaben: INHALT.aufgaben.slice(0, 3) })).toBe('Das Blatt hat nur 3 Aufgaben, für Stufe B sind 6 bis 8 vorgesehen.')
  })

  it('fragt vor dem Entfernen und vor dem Speichern mit zu wenigen Aufgaben nach', async () => {
    const patches = backend()
    await editor()

    fireEvent.click(screen.getByRole('button', { name: 'Aufgabe 4 entfernen' }))
    const frage = screen.getByRole('group', { name: 'Aufgabe 4 entfernen?' })
    fireEvent.click(within(frage).getByRole('button', { name: 'Abbrechen' }))
    expect(screen.getByLabelText('Anweisung Aufgabe 4')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Aufgabe 4 entfernen' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Aufgabe 4 entfernen?' })).getByRole('button', { name: 'Ja, entfernen' }))
    expect(screen.queryByLabelText('Anweisung Aufgabe 4')).not.toBeInTheDocument()
    expect(screen.getByText('Das Blatt hat nur 3 Aufgaben, für Stufe A sind 4 bis 5 vorgesehen.')).toBeInTheDocument()

    // First save asks, the second one saves
    speichern()
    expect(await screen.findByRole('alert')).toHaveTextContent('Trotzdem speichern?')
    expect(patches).toHaveLength(0)
    speichern()
    await waitFor(() => expect(patches).toHaveLength(1))
    expect(patches[0].worksheet.aufgaben).toHaveLength(3)
  })
})
