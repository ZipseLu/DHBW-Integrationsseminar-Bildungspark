import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import { getAuthToken, setAbmeldeHandler, setAuthToken } from '@/lib/api'
import { DEFAULT_SETTINGS, loadSettings, mischeEinstellungen } from '@/lib/settings'

/**
 * FE-20: Einstellungen kommen aus dem Backend (pro Konto), localStorage bleibt
 * Cache und Fallback. Der fetch wird hier gezielt nach Route und Methode
 * beantwortet, damit Laden und Speichern getrennt geprüft werden können.
 */

type Put = { url: string; body: { einstellungen?: Record<string, unknown> } }

function antwort(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubBackend(remoteEinstellungen: unknown, status = 200): Put[] {
  const puts: Put[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('/api/einstellungen')) {
        if (init?.method === 'PUT') {
          puts.push({ url, body: JSON.parse(String(init.body)) as Put['body'] })
          return antwort({ einstellungen: init.body })
        }
        return antwort(remoteEinstellungen, status)
      }
      // Lehrpläne und andere Seiten brauchen im Test keine echten Daten
      return antwort({ anzahl: 0, lernziele: [] })
    }),
  )
  return puts
}

function einstellungenOeffnen() {
  render(<App />)
  const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' })
  fireEvent.click(within(nav).getByRole('button', { name: /Einstellungen/ }))
}

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
})

afterEach(() => {
  setAbmeldeHandler(null)
  setAuthToken(null)
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('style')
})

describe('Einstellungen pro Konto (FE-20)', () => {
  it('lädt die Einstellungen des Kontos beim Start und wendet sie an', async () => {
    stubBackend({ einstellungen: { ...DEFAULT_SETTINGS, darkMode: true, accentColor: '#2A6B4B' } })

    render(<App />)

    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--background')).toBe('#0E1924'))
    expect(loadSettings()).toMatchObject({ darkMode: true, accentColor: '#2A6B4B' })
  })

  it('speichert Änderungen per PUT mit der E-Mail-Adresse des Kontos', async () => {
    const puts = stubBackend({ einstellungen: null })
    einstellungenOeffnen()

    fireEvent.click(screen.getByRole('switch', { name: 'Dunkelmodus' }))
    fireEvent.click(screen.getByRole('button', { name: 'Einstellungen speichern' }))

    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0].url).toContain('konto=c.hager%40bildungspark.example')
    expect(puts[0].body.einstellungen).toMatchObject({ darkMode: true })
    expect(loadSettings().darkMode).toBe(true)
  })

  it('behält den lokalen Stand, wenn das Backend keine Einstellungen liefert', async () => {
    window.localStorage.setItem('bildungspark.einstellungen', JSON.stringify({ ...DEFAULT_SETTINGS, accentColor: '#C42A2A' }))
    stubBackend({ error: 'db_unavailable' }, 503)

    render(<App />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())

    expect(loadSettings().accentColor).toBe('#C42A2A')
  })
})

describe('Weitere Einstellungen (FE-42)', () => {
  function kiErstellungOeffnen() {
    const nav = screen.getByRole('navigation', { name: 'Hauptnavigation' })
    fireEvent.click(within(nav).getByRole('button', { name: /KI-Erstellung/ }))
  }

  const gedrueckt = (gruppe: string) =>
    within(screen.getByRole('group', { name: gruppe }))
      .getAllByRole('button')
      .filter((b) => b.getAttribute('aria-pressed') === 'true')
      .map((b) => b.textContent)

  it('füllt die KI-Erstellung mit den gespeicherten Vorgaben vor', () => {
    stubBackend({ einstellungen: null })
    einstellungenOeffnen()
    const ki = screen.getByRole('region', { name: 'KI-Erstellung' })

    // Level T on, A off; format Piktogramm on, Text off; Standardsprache
    fireEvent.click(within(within(ki).getByRole('group', { name: 'Niveaustufen' })).getByRole('button', { name: /^T/ }))
    fireEvent.click(within(within(ki).getByRole('group', { name: 'Niveaustufen' })).getByRole('button', { name: /^A/ }))
    fireEvent.click(within(within(ki).getByRole('group', { name: 'Barrierefreiheits-Formate' })).getByRole('button', { name: /Mit Piktogrammen/ }))
    fireEvent.click(within(within(ki).getByRole('group', { name: 'Barrierefreiheits-Formate' })).getByRole('button', { name: /Standard-Text/ }))
    fireEvent.click(within(within(ki).getByRole('group', { name: 'Sprachformat' })).getByRole('button', { name: /Standardsprache/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Einstellungen speichern' }))
    expect(loadSettings()).toMatchObject({ kiStufen: ['T'], kiFormate: ['piktogramm'], kiSprache: 'Standardsprache' })

    kiErstellungOeffnen()
    expect(gedrueckt('Niveaustufen').map((t) => t?.charAt(0))).toEqual(['T'])
    expect(gedrueckt('Barrierefreiheits-Formate')).toHaveLength(1)
    expect(gedrueckt('Barrierefreiheits-Formate')[0]).toMatch(/Mit Piktogrammen/)
    expect(gedrueckt('Sprachformat')[0]).toMatch(/Standardsprache/)
  })

  it('vergrößert die Schrift der ganzen Oberfläche', () => {
    stubBackend({ einstellungen: null })
    einstellungenOeffnen()
    fireEvent.click(within(screen.getByRole('group', { name: 'Schriftgröße' })).getByRole('button', { name: 'Sehr groß' }))
    fireEvent.click(screen.getByRole('button', { name: 'Einstellungen speichern' }))

    expect(document.documentElement.style.fontSize).toBe('20px')
    expect(loadSettings().schriftgroesse).toBe('sehr-gross')
  })

  it('setzt nach Rückfrage alles auf Standard zurück', () => {
    window.localStorage.setItem('bildungspark.einstellungen', JSON.stringify({ ...DEFAULT_SETTINGS, darkMode: true, schriftgroesse: 'gross' }))
    stubBackend({ einstellungen: null })
    einstellungenOeffnen()

    fireEvent.click(screen.getByRole('button', { name: 'Auf Standard zurücksetzen' }))
    const frage = screen.getByRole('alertdialog', { name: 'Einstellungen zurücksetzen' })
    fireEvent.click(within(frage).getByRole('button', { name: 'Abbrechen' }))
    expect(loadSettings().darkMode).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Auf Standard zurücksetzen' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Zurücksetzen' }))

    expect(screen.getByText('✓ Auf Standard zurückgesetzt')).toBeInTheDocument()
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS)
    expect(document.documentElement.style.fontSize).toBe('')
    expect(screen.getByRole('switch', { name: 'Dunkelmodus' })).toHaveAttribute('aria-checked', 'false')
  })

  it('ersetzt ungültige gespeicherte Vorgaben durch die Standardwerte', () => {
    const kaputt = { kiStufen: ['X'], kiFormate: [], kiSprache: 'Englisch', schriftgroesse: 'riesig' }
    expect(mischeEinstellungen(kaputt as never)).toMatchObject({ kiStufen: ['A'], kiFormate: ['text'], kiSprache: 'Leichte Sprache', schriftgroesse: 'normal' })
  })
})

describe('Meldung, wenn das Konto nicht erreichbar ist (FE-39)', () => {
  function backendMitPut(putStatus: number) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, init?: RequestInit) => {
        if (String(input).startsWith('/api/einstellungen') && init?.method === 'PUT') return antwort({ error: 'db_unavailable' }, putStatus)
        if (String(input).startsWith('/api/einstellungen')) return antwort({ einstellungen: null })
        return antwort({ anzahl: 0, lernziele: [] })
      }),
    )
  }

  it('warnt, wenn die Einstellungen nur auf diesem Gerät gespeichert wurden', async () => {
    backendMitPut(503)
    einstellungenOeffnen()
    fireEvent.click(screen.getByRole('switch', { name: 'Dunkelmodus' }))
    fireEvent.click(screen.getByRole('button', { name: 'Einstellungen speichern' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Nur auf diesem Gerät gespeichert – das Konto ist gerade nicht erreichbar.')
    expect(screen.queryByText('✓ Gespeichert')).not.toBeInTheDocument()
    // still applied and stored locally
    expect(loadSettings().darkMode).toBe(true)
  })

  it('zeigt keine Warnung, wenn das Konto erreichbar ist', async () => {
    backendMitPut(200)
    einstellungenOeffnen()
    fireEvent.click(screen.getByRole('button', { name: 'Einstellungen speichern' }))
    expect(screen.getByText('✓ Gespeichert')).toBeInTheDocument()
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/api/einstellungen'), expect.objectContaining({ method: 'PUT' })))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('Eigenes Passwort ändern (FE-45)', () => {
  type PasswortPut = { url: string; body: { altesPasswort?: string; neuesPasswort?: string } }

  function stubPasswort(status = 200, antwortBody: unknown = { ok: true, message: 'Das Passwort wurde geändert.' }): PasswortPut[] {
    const puts: PasswortPut[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, init?: RequestInit) => {
        const url = String(input)
        if (url === '/api/auth/passwort' && init?.method === 'PUT') {
          puts.push({ url, body: JSON.parse(String(init.body)) as PasswortPut['body'] })
          return antwort(antwortBody, status)
        }
        if (url.startsWith('/api/einstellungen')) return antwort({ einstellungen: null })
        return antwort({ anzahl: 0, lernziele: [] })
      }),
    )
    return puts
  }

  function felderFuellen(alt: string, neu: string, wiederholung = neu) {
    fireEvent.change(screen.getByLabelText('Aktuelles Passwort'), { target: { value: alt } })
    fireEvent.change(screen.getByLabelText('Neues Passwort (mindestens 8 Zeichen)'), { target: { value: neu } })
    fireEvent.change(screen.getByLabelText('Neues Passwort wiederholen'), { target: { value: wiederholung } })
  }

  it('schickt das Formular per PUT und leert die Felder nach dem Erfolg', async () => {
    const puts = stubPasswort()
    setAuthToken('token-passwort')
    einstellungenOeffnen()
    felderFuellen('altung', 'neues-passwort')
    fireEvent.click(screen.getByRole('button', { name: 'Passwort ändern' }))

    await waitFor(() => expect(puts).toHaveLength(1))
    expect(puts[0].body).toEqual({ altesPasswort: 'altung', neuesPasswort: 'neues-passwort' })
    expect(await screen.findByRole('status')).toHaveTextContent('Passwort geändert')
    expect(screen.getByLabelText('Aktuelles Passwort')).toHaveValue('')
  })

  it('meldet ein falsches altes Passwort verständlich, ohne abzumelden', async () => {
    const abmelden = vi.fn()
    setAbmeldeHandler(abmelden)
    setAuthToken('token-passwort')
    stubPasswort(401, { error: 'unauthorized', code: 'altes_passwort_falsch', message: 'Das aktuelle Passwort ist falsch.' })
    einstellungenOeffnen()
    felderFuellen('falsch-alt', 'neues-passwort')
    fireEvent.click(screen.getByRole('button', { name: 'Passwort ändern' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Das aktuelle Passwort ist falsch. Sie bleiben angemeldet.')
    expect(screen.getByLabelText('Aktuelles Passwort')).toHaveAttribute('aria-describedby', 'konto-passwort-fehler')
    expect(screen.getByLabelText('Neues Passwort (mindestens 8 Zeichen)')).toHaveAttribute('aria-describedby', 'konto-passwort-fehler')
    expect(abmelden).not.toHaveBeenCalled()
    expect(getAuthToken()).toBe('token-passwort')
  })

  it('verlangt ein neues Passwort, das sich vom aktuellen unterscheidet', async () => {
    const puts = stubPasswort()
    einstellungenOeffnen()
    felderFuellen('gleiches-passwort', 'gleiches-passwort')
    fireEvent.click(screen.getByRole('button', { name: 'Passwort ändern' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('muss sich vom aktuellen Passwort unterscheiden')
    expect(puts).toHaveLength(0)
  })

  it('prüft Länge und Wiederholung schon im Formular', async () => {
    const puts = stubPasswort()
    einstellungenOeffnen()
    felderFuellen('altung', 'kurz')
    fireEvent.click(screen.getByRole('button', { name: 'Passwort ändern' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('mindestens 8 Zeichen')

    felderFuellen('altung', 'neues-passwort', 'anderes-passwort')
    fireEvent.click(screen.getByRole('button', { name: 'Passwort ändern' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Wiederholung stimmt nicht')
    expect(puts).toHaveLength(0)
  })
})
