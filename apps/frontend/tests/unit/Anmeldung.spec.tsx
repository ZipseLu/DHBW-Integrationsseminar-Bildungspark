import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Anmeldung, HINWEIS_ABGELAUFEN, HINWEIS_ABGEMELDET } from '@/Anmeldung'
import { getAuthToken, setAuthToken } from '@/lib/api'

/**
 * FE-08: login form, restoring the login after a reload, expired login and logout.
 * The backend is stubbed: one account per role, password "richtig-geheim".
 */

const KONTEN = {
  'dozent@test.example': { id: 'd1', name: 'Test Dozent', email: 'dozent@test.example', rolle: 'dozent', erstelltAm: '2026-11-01T08:00:00.000Z' },
  'admin@test.example': { id: 'a1', name: 'Test Admin', email: 'admin@test.example', rolle: 'admin', erstelltAm: '2026-11-01T08:00:00.000Z' },
} as const

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubBackend() {
  const anfragen: { url: string; auth: string | null }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const url = String(input)
      const auth = new Headers(init.headers).get('Authorization')
      anfragen.push({ url, auth })
      if (url === '/api/auth/login') {
        const { email, passwort } = JSON.parse(String(init.body)) as { email: keyof typeof KONTEN; passwort: string }
        const konto = KONTEN[email]
        if (!konto || passwort !== 'richtig-geheim') return json({ error: 'unauthorized', code: 'anmeldung_fehlgeschlagen', message: 'E-Mail-Adresse oder Passwort ist falsch' }, 401)
        return json({ token: `token-${konto.id}`, ablaufAm: '2026-11-30T08:00:00.000Z', benutzer: konto })
      }
      if (url === '/api/auth/me') {
        if (auth === 'Bearer token-d1') return json({ benutzer: KONTEN['dozent@test.example'] })
        return json({ error: 'unauthorized', code: 'token_abgelaufen', message: 'Die Anmeldung ist abgelaufen' }, 401)
      }
      // FE-45: a wrong old password is a 401 *about the password*, not about the token
      if (url === '/api/auth/passwort' && init.method === 'PUT') {
        if (auth !== 'Bearer token-d1') {
          return json({ error: 'unauthorized', code: 'token_abgelaufen', message: 'Die Anmeldung ist abgelaufen' }, 401)
        }
        const { altesPasswort } = JSON.parse(String(init.body)) as { altesPasswort: string }
        if (altesPasswort !== 'richtig-geheim') {
          return json({ error: 'unauthorized', code: 'altes_passwort_falsch', message: 'Das aktuelle Passwort ist falsch.' }, 401)
        }
        return json({ ok: true, message: 'Das Passwort wurde geändert.' })
      }
      // The pages of the app need no real data here
      return json({ anzahl: 0, lernziele: [] })
    }),
  )
  return anfragen
}

function anmelden(email: string, passwort: string) {
  fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Passwort'), { target: { value: passwort } })
  fireEvent.click(screen.getByRole('button', { name: 'Anmelden' }))
}

const navigation = () => screen.findByRole('navigation', { name: 'Hauptnavigation' })

beforeEach(() => {
  window.sessionStorage.clear()
  window.localStorage.clear()
  setAuthToken(null)
})

afterEach(() => {
  vi.unstubAllGlobals()
  setAuthToken(null)
})

describe('Anmeldung (FE-08)', () => {
  it('zeigt ohne Anmeldung nur die Login-Maske und meldet falsche Daten, ohne zu sagen, was falsch war', async () => {
    stubBackend()
    render(<Anmeldung />)

    expect(screen.getByRole('form', { name: 'Anmeldung' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Hauptnavigation' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Anmelden' })).toBeDisabled()

    anmelden('dozent@test.example', 'falsch-falsch')
    expect(await screen.findByRole('alert')).toHaveTextContent('E-Mail-Adresse oder Passwort ist falsch.')
    expect(screen.getByLabelText('E-Mail-Adresse')).toHaveValue('dozent@test.example')
    expect(screen.getByLabelText('Passwort')).toHaveValue('')
    expect(getAuthToken()).toBeNull()
  })

  it('meldet an, zeigt Name und Rolle, blendet die Benutzerverwaltung für Dozierende aus und meldet wieder ab', async () => {
    const anfragen = stubBackend()
    render(<Anmeldung />)
    anmelden('dozent@test.example', 'richtig-geheim')

    const nav = await navigation()
    expect(within(nav).queryByRole('button', { name: /Benutzerverwaltung/ })).not.toBeInTheDocument()
    expect(screen.getAllByText('Test Dozent').length).toBeGreaterThan(0)
    expect(getAuthToken()).toBe('token-d1')
    // Every further call carries the token (BE-06)
    await waitFor(() => expect(anfragen.some((a) => a.url !== '/api/auth/login' && a.auth === 'Bearer token-d1')).toBe(true))

    fireEvent.click(screen.getByRole('button', { name: 'Abmelden' }))
    expect(await screen.findByRole('form', { name: 'Anmeldung' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(HINWEIS_ABGEMELDET)
    expect(getAuthToken()).toBeNull()
    expect(window.sessionStorage.length).toBe(0)
  })

  it('zeigt Admins die Benutzerverwaltung', async () => {
    stubBackend()
    render(<Anmeldung />)
    anmelden('admin@test.example', 'richtig-geheim')
    const nav = await navigation()
    expect(within(nav).getByRole('button', { name: /Benutzerverwaltung/ })).toBeInTheDocument()
  })

  it('stellt die Anmeldung nach dem Neuladen über /api/auth/me wieder her', async () => {
    stubBackend()
    setAuthToken('token-d1')
    render(<Anmeldung />)

    expect(screen.getByRole('status')).toHaveTextContent('Anmeldung wird geprüft')
    await navigation()
    expect(screen.getAllByText('Test Dozent').length).toBeGreaterThan(0)
  })

  it('führt bei abgelaufener Anmeldung zur Login-Maske mit Hinweis', async () => {
    stubBackend()
    setAuthToken('token-alt')
    render(<Anmeldung />)

    expect(await screen.findByRole('form', { name: 'Anmeldung' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(HINWEIS_ABGELAUFEN)
    expect(getAuthToken()).toBeNull()
  })

  it('bleibt nach einem falschen alten Passwort angemeldet (FE-45 nach FE-08)', async () => {
    stubBackend()
    render(<Anmeldung />)
    anmelden('dozent@test.example', 'richtig-geheim')

    const nav = await navigation()
    fireEvent.click(within(nav).getByRole('button', { name: /Einstellungen/ }))
    fireEvent.change(await screen.findByLabelText('Aktuelles Passwort'), { target: { value: 'falsch-alt' } })
    fireEvent.change(screen.getByLabelText('Neues Passwort (mindestens 8 Zeichen)'), { target: { value: 'neues-passwort' } })
    fireEvent.change(screen.getByLabelText('Neues Passwort wiederholen'), { target: { value: 'neues-passwort' } })
    fireEvent.click(screen.getByRole('button', { name: 'Passwort ändern' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Das aktuelle Passwort ist falsch. Sie bleiben angemeldet.')
    expect(screen.queryByRole('form', { name: 'Anmeldung' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Abmelden' })).toBeInTheDocument()
    expect(getAuthToken()).toBe('token-d1')
  })

  it('führt bei abgelaufenem Token im Passwortformular zur Login-Maske (FE-45 nach FE-08)', async () => {
    stubBackend()
    render(<Anmeldung />)
    anmelden('dozent@test.example', 'richtig-geheim')

    const nav = await navigation()
    fireEvent.click(within(nav).getByRole('button', { name: /Einstellungen/ }))
    fireEvent.change(await screen.findByLabelText('Aktuelles Passwort'), { target: { value: 'richtung' } })
    fireEvent.change(screen.getByLabelText('Neues Passwort (mindestens 8 Zeichen)'), { target: { value: 'neues-passwort' } })
    fireEvent.change(screen.getByLabelText('Neues Passwort wiederholen'), { target: { value: 'neues-passwort' } })

    // Das Token läuft ab, während das Formular offen ist – dann gilt die normale 401-Behandlung.
    setAuthToken('token-abgelaufen')
    fireEvent.click(screen.getByRole('button', { name: 'Passwort ändern' }))

    expect(await screen.findByRole('form', { name: 'Anmeldung' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(HINWEIS_ABGELAUFEN)
    expect(screen.queryByText(/Sie bleiben angemeldet/)).not.toBeInTheDocument()
    expect(getAuthToken()).toBeNull()
  })
})
