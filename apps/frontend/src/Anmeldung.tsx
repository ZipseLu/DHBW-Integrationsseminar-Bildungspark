import { useCallback, useEffect, useState } from 'react'
import App from './App'
import { ApiError, fetchAktuellesKonto, getAuthToken, logout, setAbmeldeHandler, type Konto } from '@/lib/api'
import { staffUserAusKonto } from '@/lib/benutzer'
import { LoginPage } from '@/pages/anmeldung/LoginPage'

type Zustand = { art: 'pruefen' } | { art: 'abgemeldet'; hinweis: string | null } | { art: 'angemeldet'; konto: Konto }

export const HINWEIS_ABGELAUFEN = 'Ihre Anmeldung ist abgelaufen. Bitte melden Sie sich erneut an.'
export const HINWEIS_ABGEMELDET = 'Sie wurden abgemeldet.'

/**
 * FE-08: login gate in front of the app.
 *
 * - No token: login form.
 * - Token in the sessionStorage (page reloaded): GET /api/auth/me restores the account.
 * - The backend rejects the token later (expired, account deleted): apiFetch discards it
 *   and calls the logout handler -> login form with a note.
 * - "Abmelden" in the sidebar: token discarded -> login form.
 *
 * <App> gets a `key` per account, so nothing of the previous person stays in memory
 * when someone else logs in on a shared computer.
 */
export function Anmeldung() {
  const [zustand, setZustand] = useState<Zustand>(() => (getAuthToken() ? { art: 'pruefen' } : { art: 'abgemeldet', hinweis: null }))

  useEffect(() => {
    setAbmeldeHandler(() => setZustand({ art: 'abgemeldet', hinweis: HINWEIS_ABGELAUFEN }))
    return () => setAbmeldeHandler(null)
  }, [])

  useEffect(() => {
    if (zustand.art !== 'pruefen') return
    let aktiv = true
    fetchAktuellesKonto()
      .then((konto) => {
        if (aktiv) setZustand({ art: 'angemeldet', konto })
      })
      .catch((error: unknown) => {
        if (!aktiv) return
        // 401: apiFetch already discarded the token and called the handler.
        // Server unreachable: the token stays, a reload tries again.
        if (!(error instanceof ApiError && error.status === 401)) {
          setZustand({ art: 'abgemeldet', hinweis: error instanceof ApiError ? error.message : null })
        }
      })
    return () => {
      aktiv = false
    }
  }, [zustand.art])

  const abmelden = useCallback(() => {
    logout()
    setZustand({ art: 'abgemeldet', hinweis: HINWEIS_ABGEMELDET })
  }, [])

  if (zustand.art === 'pruefen') {
    return (
      <main className="min-h-screen flex items-center justify-center text-sm" style={{ backgroundColor: 'var(--background)', color: 'var(--muted-foreground)' }}>
        <p role="status">Anmeldung wird geprüft …</p>
      </main>
    )
  }
  if (zustand.art === 'abgemeldet') {
    return <LoginPage hinweis={zustand.hinweis} onAngemeldet={(konto) => setZustand({ art: 'angemeldet', konto })} />
  }
  return <App key={zustand.konto.id} user={staffUserAusKonto(zustand.konto)} onLogout={abmelden} />
}
