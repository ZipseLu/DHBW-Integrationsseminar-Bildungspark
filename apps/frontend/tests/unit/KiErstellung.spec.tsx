import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import type { ArbeitsblattResult } from '@/lib/api'

/**
 * Tests der KI-Erstellung gegen ein gemocktes Backend (globales fetch).
 * Es laeuft kein Server – jede Antwort wird hier vorgegeben.
 */

vi.mock('file-saver', () => ({ saveAs: vi.fn() }))
import { saveAs } from 'file-saver'

const RESULT: ArbeitsblattResult = {
  worksheet: {
    titel: 'Der LKW ist da',
    berufsfeld: 'Lagerlogistik, Handel & Versand',
    stufe: 'T',
    format: 'text',
    sprache: 'Leichte Sprache',
    lernziel: 'Güter entladen',
    einleitung: 'Ein LKW bringt Ware.\nAchtung: Bleib hinter der gelben Linie.',
    aufgaben: [
      { nr: 1, typ: 'ankreuzen', anweisung: 'Kreuze an.', optionen: ['Ich sage Bescheid.', 'Ich gehe weg.'], loesung: 'Ich sage Bescheid.' },
      { nr: 2, typ: 'zuordnen', anweisung: 'Verbinde.', optionen: ['LKW | Bringt Ware', 'Regal | Lagerplatz'] },
      { nr: 3, typ: 'malen', anweisung: 'Male einen LKW.' },
      { nr: 4, typ: 'praxis', anweisung: 'Frage deinen Anleiter: War das richtig?' },
    ],
    woerterbuch: [{ wort: 'Ent-laden', erklaerung: 'Die Ware aus dem LKW holen.' }],
    hinweisAnleiter: 'Zeit: 20 Minuten.',
    baustein: 1,
    ausbildungsbaustein: 'Wareneingang',
  },
  meta: {
    provider: 'gemini',
    model: 'mock',
    mocked: true,
    durationMs: 12,
    promptVersion: '1.0.0',
    attempts: 0,
    usage: null,
    validation: { ok: false, hinweise: ['Aufgabe 1: Satz mit 14 Wörtern, Stufe T erlaubt höchstens 12'] },
  },
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function requestBody(call: unknown[]): Record<string, unknown> {
  const init = call[1] as RequestInit
  return JSON.parse(String(init.body)) as Record<string, unknown>
}

function openKiErstellung() {
  render(<App />)
  const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' })
  fireEvent.click(within(nav).getByRole('button', { name: /KI-Erstellung/ }))
}

let fetchMock: ReturnType<typeof vi.fn>

type Handlers = {
  generate?: (body: Record<string, unknown>) => Response | Promise<Response>
  docx?: () => Response
  lehrplaene?: () => Response
  save?: (body: Record<string, unknown>) => Response | Promise<Response>
  /** Further endpoints (web search, editor); undefined = not handled here */
  andere?: (url: string, init?: RequestInit) => Response | undefined
}

/** Gemocktes Backend: beantwortet die drei Endpunkte, die die Seite aufruft */
function mockBackend(handlers: Handlers = {}) {
  let saveNr = 0
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const andere = handlers.andere?.(url, init)
    if (andere) return andere
    if (url === '/api/lehrplaene') return handlers.lehrplaene?.() ?? jsonResponse({ anzahl: 0, lernziele: [] })
    if (url === '/api/ai/arbeitsblatt/docx') return handlers.docx?.() ?? jsonResponse({ error: 'nicht_gemockt', message: 'kein docx-Mock' }, 500)
    if (url === '/api/ai/arbeitsblatt') return handlers.generate ? handlers.generate(JSON.parse(String(init?.body))) : jsonResponse(RESULT)
    if (url === '/api/arbeitsblaetter' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>
      return handlers.save ? handlers.save(body) : jsonResponse({ arbeitsblatt: { id: `id-${++saveNr}`, inhalt: body.worksheet } }, 201)
    }
    return jsonResponse({ error: 'not_found', message: url }, 404)
  })
}

const generateCalls = () => fetchMock.mock.calls.filter((call) => call[0] === '/api/ai/arbeitsblatt')
const saveCalls = () => fetchMock.mock.calls.filter((call) => call[0] === '/api/arbeitsblaetter' && (call[1] as RequestInit | undefined)?.method === 'POST')

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  mockBackend()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('KI-Erstellung – Formular', () => {
  it('bietet die Lernziele des gewaehlten Berufsbilds aus dem Lehrplan an', () => {
    openKiErstellung()
    const select = screen.getByLabelText('Lernziel aus dem Lehrplan') as HTMLSelectElement
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Baustein 1 · Begleitpapiere prüfen',
      'Baustein 1 · Güter entladen',
      'Baustein 2 · Vorschriften bei Verpackung und Transport',
      'Baustein 3 · Güter auszeichnen und sortieren',
    ])

    fireEvent.change(screen.getByLabelText('Berufsfeld'), { target: { value: 'Metalltechnik & Montage' } })
    expect(within(select).getAllByRole('option')).toHaveLength(3)
  })

  it('nutzt die importierten Lehrplaene, wenn das Backend welche liefert', async () => {
    const lernziel = (id: number, titel: string) => ({ id, berufsfeld: 'Metalltechnik & Montage', baustein: 2, abschnitt: 1, ausbildungsbaustein: 'Fügen', titel, niveaus: RESULT.worksheet.aufgaben && { T: { kompetenz: 'k', beispiel: '' }, A: { kompetenz: 'k', beispiel: '' }, F: { kompetenz: 'k', beispiel: '' }, B: { kompetenz: 'k', beispiel: '' } } })
    mockBackend({ lehrplaene: () => jsonResponse({ anzahl: 2, lernziele: [lernziel(1, 'Teile nach Montageplan heraussuchen'), lernziel(2, 'Ein sehr langer Lernzieltitel, der im Dropdown gekürzt werden muss, weil er sonst die Auswahl sprengt')] }) })
    openKiErstellung()

    // Der Import enthaelt nur Metall – erst dort wird die Quelle sichtbar
    fireEvent.change(screen.getByLabelText('Berufsfeld'), { target: { value: 'Metalltechnik & Montage' } })
    expect(await screen.findByText(/Quelle: 2 importierte Lernziele/)).toBeInTheDocument()
    const options = within(screen.getByLabelText('Lernziel aus dem Lehrplan')).getAllByRole('option').map((o) => o.textContent)
    expect(options[0]).toBe('Baustein 2 · Teile nach Montageplan heraussuchen')
    expect(options[1]).toMatch(/^Baustein 2 · Ein sehr langer Lernzieltitel.*…$/)
    // Lager hat im Import nichts -> gesperrt, obwohl lokale Beispiele existieren wuerden
    fireEvent.change(screen.getByLabelText('Berufsfeld'), { target: { value: 'Lagerlogistik, Handel & Versand' } })
    expect(screen.getByRole('button', { name: /Generieren nicht möglich/ })).toBeDisabled()
  })

  it('übernimmt das gewählte Lernziel ohne Baustein als Suchbegriff für die Internetsuche', () => {
    openKiErstellung()
    const suche = screen.getByLabelText('Suchbegriff für die Internetsuche') as HTMLInputElement
    expect(suche.value).toBe('Begleitpapiere prüfen')

    fireEvent.change(screen.getByLabelText('Lernziel aus dem Lehrplan'), { target: { value: 'lokal-2' } })
    expect(suche.value).toBe('Güter entladen')

    // Der Suchbegriff bleibt änderbar und darf auch ganz gelöscht werden
    fireEvent.change(suche, { target: { value: '' } })
    expect(suche.value).toBe('')
    fireEvent.change(suche, { target: { value: 'Gabelstapler' } })
    expect(suche.value).toBe('Gabelstapler')
  })

  it('kürzt lange importierte Lernziele für die Suche an einer Wortgrenze', async () => {
    const niveaus = { T: { kompetenz: 'k', beispiel: '' }, A: { kompetenz: 'k', beispiel: '' }, F: { kompetenz: 'k', beispiel: '' }, B: { kompetenz: 'k', beispiel: '' } }
    mockBackend({
      lehrplaene: () =>
        jsonResponse({
          anzahl: 1,
          lernziele: [{ id: 1, berufsfeld: 'Lagerlogistik, Handel & Versand', baustein: 1, abschnitt: 1, ausbildungsbaustein: 'Wareneingang', titel: 'Begleitpapiere unter Berücksichtigung von Zoll- und Gefahrgutvorschriften und nach betrieblichen Vorgaben prüfen', niveaus }],
        }),
    })
    openKiErstellung()

    expect(await screen.findByText(/Quelle: 1 importierte Lernziele/)).toBeInTheDocument()
    const suche = screen.getByLabelText('Suchbegriff für die Internetsuche') as HTMLInputElement
    expect(suche.value).toBe('Begleitpapiere unter Berücksichtigung von Zoll- und Gefahrgutvorschriften')
  })

  it('sperrt das Generieren fuer Berufsfelder ohne Lehrplan', () => {
    openKiErstellung()
    fireEvent.change(screen.getByLabelText('Berufsfeld'), { target: { value: 'Garten- und Landschaftsbau' } })

    expect(screen.getByRole('note')).toHaveTextContent('noch keine Lehrpläne hinterlegt')
    expect(screen.getByRole('button', { name: /Generieren nicht möglich/ })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /Varianten? generieren/ })).not.toBeInTheDocument()
  })
})

describe('KI-Erstellung – Generierung', () => {
  it('ruft das Backend je Variante nacheinander auf und zeigt die Ergebnisse', async () => {
    mockBackend({
      generate: (body) => jsonResponse({ ...RESULT, worksheet: { ...RESULT.worksheet, stufe: body.stufe as 'T' | 'A', titel: `Blatt ${String(body.stufe)}` } }),
    })
    openKiErstellung()

    fireEvent.change(screen.getByLabelText('Lernziel aus dem Lehrplan'), { target: { value: 'lokal-2' } })
    fireEvent.change(screen.getByLabelText(/Thema \/ Titel/), { target: { value: 'LKW am Tor' } })
    fireEvent.click(screen.getByRole('button', { name: /^T\s*Tätigkeit$/ }))
    fireEvent.click(screen.getByRole('button', { name: '✦ 2 Varianten generieren' }))

    const result = await screen.findByRole('region', { name: 'Erstellte Varianten' })
    await within(result).findByText('✓ 2 Varianten erstellt')

    expect(generateCalls()).toHaveLength(2)
    const first = requestBody(generateCalls()[0])
    const second = requestBody(generateCalls()[1])
    expect([first.stufe, second.stufe].sort()).toEqual(['A', 'T'])
    expect(first.format).toBe('text')
    expect(first.sprache).toBe('Leichte Sprache')
    expect(first.thema).toBe('LKW am Tor')
    expect(first.lernziel).toMatchObject({ berufsfeld: 'Lagerlogistik, Handel & Versand', baustein: 1, titel: 'Güter entladen' })
    expect((first.lernziel as { niveaus: Record<string, unknown> }).niveaus).toHaveProperty('B')

    expect(within(result).getByText(/„LKW am Tor"/)).toBeInTheDocument()
    expect(within(result).getByText('Blatt T')).toBeInTheDocument()
    expect(within(result).getByText('Blatt A')).toBeInTheDocument()
    expect(within(result).getByText(/Kein API-Key – Beispielantwort \(Mock\)/)).toBeInTheDocument()
    expect(within(result).getAllByText(/Validator: 1 Hinweise/)).toHaveLength(2)
    expect(within(result).getAllByText('Aufgabe 4: Praxis-Übung')).toHaveLength(2)
    expect(within(result).getAllByText(/Hinweis für die Lehrkraft:/)).toHaveLength(2)
  })

  it('zeigt waehrend der Generierung den Fortschritt an', async () => {
    // Jede Backend-Antwort wird erst auf Kommando freigegeben, damit der Fortschritt sichtbar bleibt
    const pending: Array<(value: Response) => void> = []
    mockBackend({ generate: () => new Promise<Response>((resolve) => pending.push(resolve)) })
    openKiErstellung()

    fireEvent.click(screen.getByRole('button', { name: /^T\s*Tätigkeit$/ }))
    fireEvent.click(screen.getByRole('button', { name: '✦ 2 Varianten generieren' }))

    expect(await screen.findByText(/^Variante 1 von 2 …/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Variante 1 von 2 wird erstellt/ })).toBeDisabled()
    expect(generateCalls()).toHaveLength(1)

    pending[0](jsonResponse(RESULT))
    expect(await screen.findByText(/^Variante 2 von 2 …/)).toBeInTheDocument()
    expect(generateCalls()).toHaveLength(2)

    pending[1](jsonResponse(RESULT))
    await screen.findByText('✓ 2 Varianten erstellt')
    expect(screen.queryByText(/wird erstellt/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '✦ 2 Varianten generieren' })).toBeEnabled()
  })

  it('zeigt Backend-Fehler verstaendlich an und behaelt die Eingaben', async () => {
    mockBackend({ generate: () => jsonResponse({ error: 'llm_rate_limit', message: 'Rate-Limit des KI-Anbieters erreicht.' }, 502) })
    openKiErstellung()

    fireEvent.change(screen.getByLabelText(/Thema \/ Titel/), { target: { value: 'Gabelstapler' } })
    fireEvent.click(screen.getByRole('button', { name: /^T\s*Tätigkeit$/ }))
    fireEvent.click(screen.getByRole('button', { name: '✦ 2 Varianten generieren' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Fehler bei Variante 1 von 2')
    expect(alert).toHaveTextContent('Rate-Limit des KI-Anbieters erreicht.')
    expect(alert).toHaveTextContent('Die übrigen Varianten wurden nicht erstellt.')
    expect(generateCalls()).toHaveLength(1)

    expect(screen.getByLabelText(/Thema \/ Titel/)).toHaveValue('Gabelstapler')
    expect(screen.getByRole('button', { name: '✦ 2 Varianten generieren' })).toBeEnabled()
  })

  it('meldet ein nicht erreichbares Backend', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    openKiErstellung()
    fireEvent.click(screen.getByRole('button', { name: '✦ 1 Variante generieren' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Der Server ist nicht erreichbar')
  })

  it('laedt eine Variante als Word-Datei herunter', async () => {
    mockBackend({
      docx: () =>
        new Response(new Blob(['PK']), {
          status: 200,
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'Content-Disposition': `attachment; filename="Lager_T-text.docx"; filename*=UTF-8''${encodeURIComponent('Lagerlogistik_BS1_Güter_entladen_T-text.docx')}`,
          },
        }),
    })
    openKiErstellung()
    fireEvent.click(screen.getByRole('button', { name: '✦ 1 Variante generieren' }))
    await screen.findByText('✓ 1 Variante erstellt')

    fireEvent.click(screen.getByRole('button', { name: '📄 .docx' }))

    await waitFor(() => expect(saveAs).toHaveBeenCalledTimes(1))
    const docxCall = fetchMock.mock.calls.find((call) => call[0] === '/api/ai/arbeitsblatt/docx')
    expect(docxCall).toBeDefined()
    expect(requestBody(docxCall as unknown[])).toHaveProperty('worksheet.titel', 'Der LKW ist da')
    expect(vi.mocked(saveAs).mock.calls[0][1]).toBe('Lagerlogistik_BS1_Güter_entladen_T-text.docx')
  })
})

describe('KI-Erstellung – Speichern (FE-02)', () => {
  async function generiere(varianten: 1 | 2 = 1) {
    mockBackendForSave()
    openKiErstellung()
    fireEvent.change(screen.getByLabelText(/Thema \/ Titel/), { target: { value: 'LKW am Tor' } })
    if (varianten === 2) fireEvent.click(screen.getByRole('button', { name: /^T\s*Tätigkeit$/ }))
    fireEvent.click(screen.getByRole('button', { name: varianten === 2 ? '✦ 2 Varianten generieren' : '✦ 1 Variante generieren' }))
    return screen.findByRole('region', { name: 'Erstellte Varianten' })
  }

  let saveHandler: Handlers['save']
  function mockBackendForSave() {
    mockBackend({
      generate: (body) => jsonResponse({ ...RESULT, worksheet: { ...RESULT.worksheet, stufe: body.stufe as 'T' | 'A', titel: `Blatt ${String(body.stufe)}` } }),
      save: saveHandler,
    })
  }

  beforeEach(() => {
    saveHandler = undefined
  })

  it('speichert eine Variante mit KI-Metadaten und Ersteller', async () => {
    const region = await generiere()
    await within(region).findByText('✓ 1 Variante erstellt')

    fireEvent.click(within(region).getByRole('button', { name: '💾 Speichern' }))
    expect(await within(region).findByRole('button', { name: '✓ Gespeichert' })).toBeDisabled()

    expect(saveCalls()).toHaveLength(1)
    const body = requestBody(saveCalls()[0])
    expect(body).toMatchObject({ erstelltVon: 'Celine Hager', notiz: 'KI-Erstellung: LKW am Tor', elternId: null })
    expect(body).toHaveProperty('worksheet.titel', 'Blatt A')
    expect(body).toHaveProperty('meta.mocked', true)
    expect(within(region).getByRole('button', { name: '✓ Alle in der Bibliothek' })).toBeDisabled()
  })

  it('"Alle zur Bibliothek hinzufügen" speichert nacheinander und verknüpft die Varianten', async () => {
    const region = await generiere(2)
    await within(region).findByText('✓ 2 Varianten erstellt')

    fireEvent.click(within(region).getByRole('button', { name: '💾 Alle zur Bibliothek hinzufügen' }))
    expect(await within(region).findByRole('button', { name: '✓ Alle in der Bibliothek' })).toBeDisabled()

    expect(saveCalls()).toHaveLength(2)
    expect(requestBody(saveCalls()[0]).elternId).toBeNull()
    // Das erste gespeicherte Blatt (Mock-ID id-1) ist Eltern-Blatt der zweiten Variante
    expect(requestBody(saveCalls()[1]).elternId).toBe('id-1')
    expect(within(region).getAllByRole('button', { name: '✓ Gespeichert' })).toHaveLength(2)
  })

  it('zeigt einen Fehler und erlaubt einen neuen Versuch', async () => {
    saveHandler = () => jsonResponse({ error: 'db_unavailable', message: 'Die Datenbank ist nicht verfügbar.' }, 503)
    const region = await generiere()
    await within(region).findByText('✓ 1 Variante erstellt')

    fireEvent.click(within(region).getByRole('button', { name: '💾 Speichern' }))
    expect(await within(region).findByText('Nicht gespeichert: Die Datenbank ist nicht verfügbar.')).toBeInTheDocument()
    expect(within(region).getByRole('button', { name: '💾 Speichern' })).toBeEnabled()
  })

  it('sperrt das Speichern, solange noch generiert wird', async () => {
    const pending: Array<(value: Response) => void> = []
    mockBackend({ generate: () => new Promise<Response>((resolve) => pending.push(resolve)) })
    openKiErstellung()
    fireEvent.click(screen.getByRole('button', { name: /^T\s*Tätigkeit$/ }))
    fireEvent.click(screen.getByRole('button', { name: '✦ 2 Varianten generieren' }))

    pending[0](jsonResponse(RESULT))
    const region = await screen.findByRole('region', { name: 'Erstellte Varianten' })
    expect(await within(region).findByRole('button', { name: '💾 Speichern' })).toBeDisabled()
    expect(within(region).queryByRole('button', { name: /Alle zur Bibliothek/ })).not.toBeInTheDocument()

    pending[1](jsonResponse(RESULT))
    await within(region).findByText('✓ 2 Varianten erstellt')
    expect(within(region).getAllByRole('button', { name: '💾 Speichern' })[0]).toBeEnabled()
  })
})

describe('KI-Erstellung – React-Keys (FE-03)', () => {
  it('meldet keine doppelten Keys, wenn zwei Varianten gleiche Stufe und gleiches Format haben', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    // Das Backend liefert fuer beide Anfragen Stufe T und Format text – frueher entstand
    // dadurch zweimal der Key "T-text" ("Encountered two children with the same key").
    mockBackend()
    openKiErstellung()
    fireEvent.click(screen.getByRole('button', { name: /^T\s*Tätigkeit$/ }))
    fireEvent.click(screen.getByRole('button', { name: '✦ 2 Varianten generieren' }))

    await screen.findByText('✓ 2 Varianten erstellt')
    expect(screen.getAllByRole('article', { name: /Der LKW ist da/ })).toHaveLength(2)

    const keyWarnungen = consoleError.mock.calls.filter((call) => call.some((arg) => String(arg).includes('same key')))
    expect(keyWarnungen).toEqual([])
    consoleError.mockRestore()
  })
})

describe('KI-Erstellung – Internet-Vorlage anpassen (FE-35)', () => {
  const TREFFER = { title: 'PDF Arbeitsblatt Begleitpapiere', url: 'https://example.de/begleitpapiere.pdf', snippet: 'Lieferschein prüfen', source: 'example.de', fileType: 'pdf', mocked: false }

  function webBackend(dokument: () => Response) {
    mockBackend({
      andere: (url) => {
        if (url.startsWith('/api/web-search?')) return jsonResponse({ query: 'x', results: [TREFFER], count: 1 })
        if (url === '/api/web-search/dokument') return dokument()
        return undefined
      },
    })
  }

  async function waehleTreffer() {
    openKiErstellung()
    fireEvent.click(screen.getByRole('button', { name: /Suchen/ }))
    const treffer = await screen.findByText('PDF Arbeitsblatt Begleitpapiere')
    fireEvent.click(within(treffer.closest('div.rounded-lg') as HTMLElement).getByRole('button', { name: 'Auswählen' }))
  }

  it('liest das gewählte Dokument und erstellt daraus angepasste Varianten', async () => {
    webBackend(() => jsonResponse({ text: 'Aufgabe 1: Prüfe den Lieferschein.', dateityp: 'pdf', gekuerzt: false, mocked: false }))
    await waehleTreffer()

    fireEvent.click(screen.getByRole('button', { name: '✦ 4 Varianten aus diesem Dokument erstellen' }))

    const region = await screen.findByRole('region', { name: 'Erstellte Varianten' })
    await within(region).findByText('✓ 4 Varianten erstellt')
    const dokumentAufruf = fetchMock.mock.calls.find((call) => call[0] === '/api/web-search/dokument')
    expect(requestBody(dokumentAufruf as unknown[])).toEqual({ url: TREFFER.url })

    const generiert = fetchMock.mock.calls.filter((call) => call[0] === '/api/ai/arbeitsblatt').map(requestBody)
    expect(generiert.map((b) => b.stufe)).toEqual(['T', 'A', 'F', 'B'])
    expect(generiert[0].erwartungen).toContain('Vorhandenes Arbeitsblatt „Arbeitsblatt Begleitpapiere“ als Vorlage verwenden')
    expect(generiert[0].erwartungen).toContain('Aufgabe 1: Prüfe den Lieferschein.')
    expect(within(region).getByRole('link', { name: 'Arbeitsblatt Begleitpapiere' })).toHaveAttribute('href', TREFFER.url)
    expect(screen.getByText(/Dokument übernommen/)).toBeInTheDocument()
  })

  it('zeigt verständlich an, wenn das Dokument nicht gelesen werden kann', async () => {
    webBackend(() => jsonResponse({ error: 'pdf_nicht_lesbar', message: 'PDF-Dateien kann das Backend nur mit eingerichteter Gemini-KI lesen.' }, 422))
    await waehleTreffer()

    fireEvent.click(screen.getByRole('button', { name: /aus diesem Dokument erstellen/ }))

    expect(await screen.findByText(/nur mit eingerichteter Gemini-KI lesen/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Erstellte Varianten' })).not.toBeInTheDocument()
    expect(fetchMock.mock.calls.some((call) => call[0] === '/api/ai/arbeitsblatt')).toBe(false)
  })

  it('speichert eine Variante beim Bearbeiten und zeigt danach den geänderten Inhalt', async () => {
    let gespeichert: Record<string, unknown> | null = null
    const patches: Record<string, unknown>[] = []
    mockBackend({
      andere: (url, init) => {
        if (url !== '/api/arbeitsblaetter/id-1') return undefined
        if (init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as { worksheet: Record<string, unknown> }
          patches.push(body)
          gespeichert = { ...(gespeichert as Record<string, unknown>), inhalt: body.worksheet, titel: body.worksheet.titel, version: 2 }
        }
        return jsonResponse({ arbeitsblatt: gespeichert })
      },
      save: (body) => {
        const worksheet = body.worksheet as Record<string, unknown>
        gespeichert = {
          id: 'id-1', titel: worksheet.titel, berufsfeld: worksheet.berufsfeld, baustein: 1, ausbildungsbaustein: 'Wareneingang', lernziel: worksheet.lernziel,
          stufe: worksheet.stufe, format: worksheet.format, sprache: worksheet.sprache, status: 'entwurf', kiGeneriert: true, favorit: false, elternId: null,
          version: 1, erstelltVon: 'Celine Hager', erstelltAm: '2026-11-15T10:00:00.000Z', geaendertAm: '2026-11-15T10:00:00.000Z', inhalt: worksheet,
        }
        return jsonResponse({ arbeitsblatt: gespeichert }, 201)
      },
    })
    openKiErstellung()
    fireEvent.click(screen.getByRole('button', { name: '✦ 1 Variante generieren' }))
    const region = await screen.findByRole('region', { name: 'Erstellte Varianten' })
    await within(region).findByText('✓ 1 Variante erstellt')

    fireEvent.click(within(region).getByRole('button', { name: '✎ Bearbeiten' }))

    const dialog = await screen.findByRole('dialog', { name: 'Arbeitsblatt bearbeiten' })
    expect(saveCalls()).toHaveLength(1)
    expect(within(region).getByRole('button', { name: '✓ Gespeichert' })).toBeDisabled()
    const titel = await within(dialog).findByLabelText('Titel')
    fireEvent.change(titel, { target: { value: 'Der LKW ist angekommen' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Änderungen speichern' }))

    expect(await within(dialog).findByText('✓ Gespeichert als Version 2')).toBeInTheDocument()
    expect(patches).toHaveLength(1)
    expect(patches[0]).toMatchObject({ autor: 'Celine Hager', worksheet: { titel: 'Der LKW ist angekommen' } })
    // The card shows the edited content
    expect(within(region).getByRole('article', { name: /Der LKW ist angekommen/ })).toHaveTextContent('✎ bearbeitet')
  })
})
