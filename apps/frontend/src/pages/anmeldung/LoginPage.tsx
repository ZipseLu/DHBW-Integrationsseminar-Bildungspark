import { useEffect, useRef, useState, type FormEvent } from 'react'
import logo from '@/assets/bildungspark-logo.png'
import { ApiError, login, type Konto } from '@/lib/api'

type Props = {
  onAngemeldet: (konto: Konto) => void
  /** Note above the form, e.g. after the login expired or after logging out */
  hinweis?: string | null
}

/** Message for a failed login – never says whether the email or the password was wrong */
export function anmeldeFehlertext(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'E-Mail-Adresse oder Passwort ist falsch.'
    if (error.status === 400) return 'Bitte E-Mail-Adresse und Passwort eingeben.'
    if (error.status === 503) return 'Die Anmeldung ist gerade nicht möglich, weil die Datenbank nicht erreichbar ist. Bitte später erneut versuchen.'
    return error.message
  }
  return 'Die Anmeldung ist gerade nicht möglich. Bitte erneut versuchen.'
}

/**
 * FE-08: login form. Shown by <Anmeldung> as long as nobody is logged in;
 * since BE-06 the backend answers every other request without a token with 401.
 * Based on the draft by A. Mustajbegovic (branch feature/fe-08-anmeldung).
 */
export function LoginPage({ onAngemeldet, hinweis = null }: Props) {
  const [email, setEmail] = useState('')
  const [passwort, setPasswort] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const aktiv = useRef(true)
  const passwortFeld = useRef<HTMLInputElement>(null)

  useEffect(() => {
    aktiv.current = true
    document.title = 'Anmelden – Arbeitsblattverwaltung'
    return () => {
      aktiv.current = false
    }
  }, [])

  async function absenden(event: FormEvent) {
    event.preventDefault()
    if (laeuft) return
    setLaeuft(true)
    setFehler(null)
    try {
      const { benutzer } = await login(email.trim(), passwort)
      if (aktiv.current) onAngemeldet(benutzer)
    } catch (error) {
      if (!aktiv.current) return
      setFehler(anmeldeFehlertext(error))
      setPasswort('')
      setLaeuft(false)
      passwortFeld.current?.focus()
    }
  }

  const feldStil = { backgroundColor: 'var(--background)', border: '1px solid var(--border)', color: 'var(--foreground)' }

  return (
    <main
      id="inhalt"
      className="min-h-screen flex items-center justify-center p-5"
      style={{ backgroundColor: 'var(--background)', color: 'var(--foreground)' }}
    >
      <section
        className="w-full max-w-md p-6 sm:p-8 rounded-lg"
        style={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)' }}
        aria-labelledby="login-titel"
      >
        <img src={logo} alt="Bildungspark Heilbronn-Franken" className="block w-48 h-auto mb-6" width={426} height={103} />
        <h1 id="login-titel" className="font-display text-2xl font-semibold">
          Arbeitsblattverwaltung
        </h1>
        <p className="text-sm mt-2 mb-6" style={{ color: 'var(--muted-foreground)' }}>
          Bitte melden Sie sich mit Ihrem Mitarbeiterkonto an.
        </p>

        {hinweis && !fehler && (
          <p role="status" className="text-sm mb-4 px-3 py-2 rounded" style={{ backgroundColor: 'var(--muted)', color: 'var(--foreground)' }}>
            {hinweis}
          </p>
        )}

        <form onSubmit={absenden} className="flex flex-col gap-4" aria-label="Anmeldung" aria-busy={laeuft} noValidate>
          <label className="text-sm flex flex-col gap-1.5">
            E-Mail-Adresse
            <input
              type="email"
              name="email"
              autoComplete="username"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={laeuft}
              className="w-full rounded px-3 py-2.5"
              style={feldStil}
              aria-invalid={fehler ? true : undefined}
              aria-describedby={fehler ? 'login-fehler' : undefined}
            />
          </label>
          <label className="text-sm flex flex-col gap-1.5">
            Passwort
            <input
              ref={passwortFeld}
              type="password"
              name="passwort"
              autoComplete="current-password"
              required
              maxLength={200}
              value={passwort}
              onChange={(e) => setPasswort(e.target.value)}
              disabled={laeuft}
              className="w-full rounded px-3 py-2.5"
              style={feldStil}
              aria-invalid={fehler ? true : undefined}
              aria-describedby={fehler ? 'login-fehler' : undefined}
            />
          </label>
          {fehler && (
            <p id="login-fehler" role="alert" className="text-sm" style={{ color: 'var(--danger)' }}>
              {fehler}
            </p>
          )}
          <button
            type="submit"
            disabled={laeuft || !email.trim() || !passwort}
            className="rounded px-4 py-2.5 text-sm font-medium disabled:opacity-60"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }}
          >
            {laeuft ? 'Anmeldung läuft …' : 'Anmelden'}
          </button>
        </form>
        <p className="text-xs mt-6" style={{ color: 'var(--muted-foreground)' }}>
          Passwort vergessen? Ein neues Passwort vergibt eine Administratorin oder ein Administrator in der Benutzerverwaltung.
        </p>
      </section>
    </main>
  )
}
