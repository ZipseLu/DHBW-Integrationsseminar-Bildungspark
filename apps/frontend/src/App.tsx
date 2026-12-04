import { useCallback, useEffect, useRef, useState } from 'react'
import { KEIN_KI_STAND, VerlassenDialog, hatUngesichertes, type KiStand } from '@/components/VerlassenDialog'
import { NAV_ITEMS } from '@/data/constants'
import { CURRENT_USER, STAFF_USERS } from '@/data/users'
import { Fehlergrenze } from '@/components/Fehlergrenze'
import { Fussleiste } from '@/layout/Fussleiste'
import { Header } from '@/layout/Header'
import { MobilMenue } from '@/layout/MobilMenue'
import { Sidebar } from '@/layout/Sidebar'
import { fetchEinstellungen, saveEinstellungen } from '@/lib/api'
import type { KiVorauswahl } from '@/lib/lehrplaene'
import { applyTheme, loadSettings, mischeEinstellungen, saveSettings } from '@/lib/settings'
import { useTeilnehmende } from '@/lib/teilnehmende'
import { ArbeitsblaetterPage } from '@/pages/arbeitsblaetter/ArbeitsblaetterPage'
import { BenutzerverwaltungPage } from '@/pages/benutzerverwaltung/BenutzerverwaltungPage'
import { DashboardPage } from '@/pages/dashboard/DashboardPage'
import { EinstellungenPage } from '@/pages/einstellungen/EinstellungenPage'
import { KiErstellungPage } from '@/pages/ki-erstellung/KiErstellungPage'
import { LehrplaenePage } from '@/pages/lehrplaene/LehrplaenePage'
import { TeilnehmendePage } from '@/pages/teilnehmende/TeilnehmendePage'
import type { AppSettings, NavItem, StaffUser } from '@/types'

/**
 * Prototyp-Frontend der Arbeitsblattverwaltung.
 *
 * Alle Seiten des Figma-Mockups sind vorhanden und sprechen mit dem Backend.
 * Die Anmeldung (FE-08) liegt davor in src/Anmeldung.tsx: Sie rendert die App erst,
 * wenn jemand angemeldet ist, und übergibt das Konto als `user`.
 *
 * Seitenuebergreifende Daten (Teilnehmende, Mitarbeiterkonten, Einstellungen) liegen hier, damit sie beim Seitenwechsel erhalten bleiben.
 */
type Props = {
  /** Logged-in account (FE-08). Without it (tests, isolated rendering) the placeholder account is shown */
  user?: StaffUser
  /** "Abmelden" in the sidebar */
  onLogout?: () => void
}

export default function App({ user = CURRENT_USER, onLogout }: Props) {
  // The app always starts on the dashboard (landing page after login)
  const [activeNav, setActiveNav] = useState<NavItem>('dashboard')
  const [favoriteIds, setFavoriteIds] = useState<number[]>([])
  // FE-12: profiles from GET /api/teilnehmende (sample data if the backend is unavailable)
  const teilnehmende = useTeilnehmende(activeNav === 'dashboard' || activeNav === 'teilnehmer')
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([...STAFF_USERS])
  const [settings, setSettings] = useState<AppSettings>(loadSettings)
  // Verhindert, dass ein spaet eintreffendes Laden ein frisch gespeichertes Formular ueberschreibt
  const settingsGeaendert = useRef(false)
  // Lernziel, das von der Seite Lehrpläne an die KI-Erstellung uebergeben wird
  const [kiVorauswahl, setKiVorauswahl] = useState<KiVorauswahl | null>(null)

  // Content column is exactly one screen high: only <main> scrolls, sidebar and header stay in place
  const inhaltRef = useRef<HTMLDivElement>(null)

  /** Switches the page and starts the new page at the top */
  function zeigeSeite(item: NavItem) {
    setActiveNav(item)
    const main = inhaltRef.current?.querySelector('main')
    if (main) main.scrollTop = 0
  }

  // FE-27: unsaved variants of the KI-Erstellung; leaving the page asks first
  const [kiStand, setKiStand] = useState<KiStand>(KEIN_KI_STAND)
  // Page or logout that waits for the answer of the "leave page?" dialog
  const [wartendesZiel, setWartendesZiel] = useState<NavItem | 'abmelden' | null>(null)
  const meldeKiStand = useCallback((stand: KiStand) => setKiStand(stand), [])

  // FE-44: sidebar as an overlay menu on narrow screens
  const [menueOffen, setMenueOffen] = useState(false)
  const menueKnopf = useRef<HTMLElement | null>(null)
  const schliesseMenue = useCallback(() => {
    setMenueOffen(false)
    // Focus back to ☰, so keyboard users continue where they were
    menueKnopf.current?.focus()
  }, [])
  function oeffneMenue() {
    menueKnopf.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setMenueOffen(true)
  }
  // Growing past the breakpoint (e.g. turning a tablet) closes the overlay
  useEffect(() => {
    if (!menueOffen || typeof window.matchMedia !== 'function') return
    const breit = window.matchMedia('(min-width: 768px)')
    const pruefen = () => {
      if (breit.matches) setMenueOffen(false)
    }
    breit.addEventListener?.('change', pruefen)
    return () => breit.removeEventListener?.('change', pruefen)
  }, [menueOffen])

  function wechsle(item: NavItem) {
    setKiVorauswahl(null)
    zeigeSeite(item)
  }

  function navigate(item: NavItem) {
    // Staying on the plain KI page keeps the variants; everything else would discard them
    const bleibtErhalten = item === 'ki-erstellung' && kiVorauswahl === null
    if (activeNav === 'ki-erstellung' && !bleibtErhalten && hatUngesichertes(kiStand)) {
      setWartendesZiel(item)
      return
    }
    wechsle(item)
  }

  // FE-08: logging out discards unsaved variants too, so it asks first like leaving the page
  function abmelden() {
    if (!onLogout) return
    if (activeNav === 'ki-erstellung' && hatUngesichertes(kiStand)) {
      setWartendesZiel('abmelden')
      return
    }
    onLogout()
  }

  // Closing or reloading the tab: the browser shows its own warning
  useEffect(() => {
    if (activeNav !== 'ki-erstellung' || !hatUngesichertes(kiStand)) return
    const warnen = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warnen)
    return () => window.removeEventListener('beforeunload', warnen)
  }, [activeNav, kiStand])

  function createFromLehrplan(vorauswahl: KiVorauswahl) {
    setKiVorauswahl(vorauswahl)
    zeigeSeite('ki-erstellung')
  }

  useEffect(() => {
    applyTheme(settings)
  }, [settings])

  // FE-20: after the login, load the settings of the account from the backend – so they
  // apply on every device. Without a backend the local values stay. The backend takes the
  // account from the token (BE-06); the email only keys the effect to the logged-in person.
  useEffect(() => {
    let aktiv = true
    void fetchEinstellungen(user.email).then((fern) => {
      if (!aktiv || !fern || settingsGeaendert.current) return
      const geladen = mischeEinstellungen(fern)
      setSettings(geladen)
      saveSettings(geladen)
    })
    return () => {
      aktiv = false
    }
  }, [user.email])

  /** Returns whether the settings also reached the account (FE-39: the page warns otherwise) */
  function handleSaveSettings(next: AppSettings): Promise<boolean> {
    setSettings(next)
    saveSettings(next) // lokaler Cache: Theme steht sofort, auch ohne Backend
    settingsGeaendert.current = true
    return saveEinstellungen(user.email, next)
  }

  const title = NAV_ITEMS.find((item) => item.id === activeNav)?.title ?? ''

  // Seitentitel im Browser-Tab, damit Screenreader den Seitenwechsel ansagen (FE-15)
  useEffect(() => {
    document.title = title ? `${title} – Arbeitsblattverwaltung` : 'Arbeitsblattverwaltung'
  }, [title])

  return (
    <div className="flex min-h-screen relative" style={{ backgroundColor: 'var(--background)', color: 'var(--foreground)' }}>
      <a href="#inhalt" className="sprunglink">
        Zum Inhalt springen
      </a>
      {/* FE-44: from 768 px the sidebar is always visible; below, ☰ in the header opens it as an overlay */}
      {!menueOffen && (
        <div className="hidden md:flex">
          <Sidebar user={user} active={activeNav} onNavigate={navigate} compact={settings.sidebarCompact} onLogout={onLogout ? abmelden : undefined} />
        </div>
      )}
      {menueOffen && (
        <MobilMenue onClose={schliesseMenue}>
          <Sidebar
            user={user}
            active={activeNav}
            onNavigate={(item) => {
              setMenueOffen(false)
              navigate(item)
            }}
            onLogout={
              onLogout
                ? () => {
                    setMenueOffen(false)
                    abmelden()
                  }
                : undefined
            }
          />
        </MobilMenue>
      )}

      <div ref={inhaltRef} className="flex-1 flex flex-col min-w-0 h-screen" data-testid="inhalt-spalte">
        <Header title={title} onCreate={() => navigate('ki-erstellung')} onMenu={oeffneMenue} menueOffen={menueOffen} />

        <main id="inhalt" tabIndex={-1} className="flex-1 p-4 md:p-8 overflow-auto focus:outline-none" data-page={activeNav}>
          {/* FE-40: an error in one page shows a message instead of a white screen; the key restarts it per page */}
          <Fehlergrenze key={activeNav} onUebersicht={() => navigate('dashboard')}>
            {activeNav === 'dashboard' && <DashboardPage participants={teilnehmende.participants} onNavigate={navigate} lernstandAktiv={teilnehmende.quelle.art === 'backend'} />}
            {activeNav === 'lehrplaene' && <LehrplaenePage onCreateWorksheet={createFromLehrplan} user={user} />}
            {activeNav === 'arbeitsblaetter' && (
              <ArbeitsblaetterPage
                user={user}
                onKiAnpassen={createFromLehrplan}
                favoriteIds={favoriteIds}
                onFavoriteIdsChange={setFavoriteIds}
              />
            )}
            {activeNav === 'ki-erstellung' && (
              <KiErstellungPage
                key={kiVorauswahl ? `${kiVorauswahl.berufsfeld}-${kiVorauswahl.titel ?? ''}-${kiVorauswahl.vorlage?.name ?? ''}-${kiVorauswahl.stufe ?? ''}-${kiVorauswahl.format ?? ''}` : 'neu'}
                vorauswahl={kiVorauswahl}
                onStand={meldeKiStand}
                vorgaben={{ stufen: settings.kiStufen, formate: settings.kiFormate, sprache: settings.kiSprache }}
                benutzerName={user.name}
              />
            )}
            {activeNav === 'teilnehmer' && (
              <TeilnehmendePage teilnehmende={teilnehmende} defaultBerufsbild={settings.defaultBerufsbild} onErstellen={createFromLehrplan} user={user} />
            )}
            {activeNav === 'benutzerverwaltung' && user.role === 'admin' && (
              <BenutzerverwaltungPage currentUser={user} users={staffUsers} onChange={setStaffUsers} />
            )}
            {activeNav === 'einstellungen' && <EinstellungenPage currentUser={user} settings={settings} onSave={handleSaveSettings} />}
          </Fehlergrenze>
          <Fussleiste />
        </main>
      </div>
      {wartendesZiel && (
        <VerlassenDialog
          stand={kiStand}
          onBleiben={() => setWartendesZiel(null)}
          onVerlassen={() => {
            const ziel = wartendesZiel
            setWartendesZiel(null)
            setKiStand(KEIN_KI_STAND)
            if (ziel === 'abmelden') onLogout?.()
            else wechsle(ziel)
          }}
        />
      )}
    </div>
  )
}
