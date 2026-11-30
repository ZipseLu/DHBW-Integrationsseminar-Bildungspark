import { useEffect, useState } from 'react'
import { LevelBadge } from '@/components/LevelBadge'
import { Modal } from '@/components/Modal'
import { formatOption } from '@/data/constants'
import { downloadGespeichertesDocx, fetchArbeitsblaetter, type GespeichertesArbeitsblatt } from '@/lib/api'
import { fehlertext } from '@/lib/gespeicherteArbeitsblaetter'
import { GespeicherteVorschau } from '@/pages/arbeitsblaetter/ArbeitsblattSeite'
import type { Level } from '@/types'

type Props = {
  berufsfeld: string
  /** Training module of the curriculum, e.g. "Güter annehmen und kontrollieren" */
  ausbildungsbaustein: string
  /** With a learning objective, worksheets for exactly this objective come first */
  lernziel?: string
  /** Selected levels (KI-Erstellung): worksheets of these levels come next */
  stufen?: readonly Level[]
  /** Short line under the heading */
  beschreibung?: string
}

/** How many suggestions are shown; the rest is counted */
export const ANZAHL_VORSCHLAEGE = 3

type Zustand = { art: 'laden' } | { art: 'aus' } | { art: 'fehler'; text: string } | { art: 'bereit'; eintraege: GespeichertesArbeitsblatt[]; gesamt: number }

/**
 * Order of the suggestions: same learning objective, then a selected level, then
 * released before draft, then the most recently changed (order of the API).
 */
export function sortiereVorschlaege(eintraege: readonly GespeichertesArbeitsblatt[], lernziel?: string, stufen: readonly Level[] = []): GespeichertesArbeitsblatt[] {
  const rang = (w: GespeichertesArbeitsblatt) =>
    (lernziel && w.lernziel === lernziel ? 0 : 4) + (stufen.includes(w.stufe) ? 0 : 2) + (w.status === 'freigegeben' ? 0 : 1)
  return eintraege
    .map((w, i) => ({ w, i }))
    .sort((a, b) => rang(a.w) - rang(b.w) || a.i - b.i)
    .map(({ w }) => w)
}

/**
 * FE-19: suggests worksheets that are already saved for a training module – on the page
 * Lehrpläne and in the KI-Erstellung, so nobody creates the same sheet twice.
 * Uses the existing list filter (GET /api/arbeitsblaetter), no own backend route.
 * Based on the draft by A. Mustajbegovic (branch feature/fe-19-materialvorschlaege).
 */
export function PassendeArbeitsblaetter({ berufsfeld, ausbildungsbaustein, lernziel, stufen = [], beschreibung }: Props) {
  const [zustand, setZustand] = useState<Zustand>({ art: 'laden' })
  const [versuch, setVersuch] = useState(0)
  const [offen, setOffen] = useState<GespeichertesArbeitsblatt | null>(null)
  const [download, setDownload] = useState<'bereit' | 'laeuft' | { fehler: string }>('bereit')

  useEffect(() => {
    let aktiv = true
    setZustand({ art: 'laden' })
    fetchArbeitsblaetter({ berufsfeld, ausbildungsbaustein, proSeite: 50, sortierung: 'neueste' })
      .then((seite) => {
        if (!aktiv) return
        // Without a usable answer (e.g. an older backend) the box disappears instead of breaking the page
        if (!Array.isArray(seite?.eintraege)) return setZustand({ art: 'aus' })
        setZustand({ art: 'bereit', eintraege: seite.eintraege, gesamt: typeof seite.gesamt === 'number' ? seite.gesamt : seite.eintraege.length })
      })
      .catch((error: unknown) => aktiv && setZustand({ art: 'fehler', text: fehlertext(error) }))
    return () => {
      aktiv = false
    }
  }, [berufsfeld, ausbildungsbaustein, versuch])

  async function word(blatt: GespeichertesArbeitsblatt) {
    setDownload('laeuft')
    try {
      await downloadGespeichertesDocx(blatt)
      setDownload('bereit')
    } catch (error) {
      setDownload({ fehler: fehlertext(error) })
    }
  }

  if (zustand.art === 'aus') return null
  const gezeigt = zustand.art === 'bereit' ? sortiereVorschlaege(zustand.eintraege, lernziel, stufen).slice(0, ANZAHL_VORSCHLAEGE) : []
  const passendeZiele = zustand.art === 'bereit' && lernziel ? zustand.eintraege.filter((w) => w.lernziel === lernziel).length : 0

  return (
    <section className="rounded-lg p-4 flex flex-col gap-3" style={{ border: '1px solid var(--border)', backgroundColor: 'var(--card)' }} aria-labelledby="passende-titel">
      <div>
        <h3 id="passende-titel" className="text-sm font-semibold">
          Schon vorhandene Arbeitsblätter
        </h3>
        <p className="text-xs mt-0.5" style={{ color: 'var(--muted-foreground)' }}>
          {beschreibung ?? `Gespeichert zu „${ausbildungsbaustein}“`}
        </p>
      </div>

      {zustand.art === 'laden' && (
        <p className="text-xs" style={{ color: 'var(--muted-foreground)' }}>
          Passende Arbeitsblätter werden gesucht …
        </p>
      )}
      {zustand.art === 'fehler' && (
        <div className="text-xs flex items-center gap-3">
          <span className="flex-1">Vorhandene Arbeitsblätter konnten nicht geladen werden: {zustand.text}</span>
          <button type="button" className="underline flex-shrink-0" onClick={() => setVersuch((n) => n + 1)}>
            Erneut laden
          </button>
        </div>
      )}
      {zustand.art === 'bereit' && gezeigt.length === 0 && (
        <p className="text-xs" style={{ color: 'var(--muted-foreground)' }}>
          Zu diesem Baustein ist noch kein Arbeitsblatt gespeichert.
        </p>
      )}
      {gezeigt.length > 0 && (
        <>
          <ul className="flex flex-col gap-2" aria-label="Vorhandene Arbeitsblätter">
            {gezeigt.map((blatt) => (
              <li key={blatt.id} className="flex items-center gap-3 text-sm">
                <LevelBadge level={blatt.stufe} />
                <div className="flex-1 min-w-0">
                  <div className="truncate" title={blatt.titel}>
                    {blatt.titel}
                  </div>
                  <div className="text-xs" style={{ color: 'var(--muted-foreground)' }}>
                    {formatOption(blatt.format).label} · {blatt.status === 'freigegeben' ? 'freigegeben' : 'Entwurf'}
                    {lernziel && blatt.lernziel === lernziel ? ' · gleiches Lernziel' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDownload('bereit')
                    setOffen(blatt)
                  }}
                  className="text-xs px-2.5 py-1.5 rounded flex-shrink-0"
                  style={{ border: '1px solid var(--border)', color: 'var(--foreground)' }}
                  aria-label={`${blatt.titel} ansehen`}
                >
                  Ansehen
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs empty:hidden" style={{ color: 'var(--muted-foreground)' }}>
            {zustand.art === 'bereit' && zustand.gesamt > gezeigt.length
              ? `${gezeigt.length} von ${zustand.gesamt} – alle findest du unter „Arbeitsblätter“ mit dem Filter für diesen Baustein.`
              : lernziel && passendeZiele === 0
                ? 'Zu genau diesem Lernziel gibt es noch keins – die Blätter oben gehören zum selben Baustein.'
                : null}
          </p>
        </>
      )}

      {offen && (
        <Modal title={offen.titel} subtitle={`Stufe ${offen.stufe} · ${formatOption(offen.format).label}`} width="max-w-3xl" onClose={() => setOffen(null)}>
          {/* Download bar stays above the scroll area; the preview below scrolls on its own.
              Block layout on purpose: in a flex column the preview (min-height: 100%) would shrink
              and the page would run underneath the button. */}
          <div className="px-6 py-3 flex items-center gap-3 flex-wrap flex-shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
            <button
              type="button"
              disabled={download === 'laeuft'}
              onClick={() => void word(offen)}
              className="rounded px-4 py-2 text-sm font-medium disabled:opacity-60"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }}
            >
              {download === 'laeuft' ? 'Word-Datei wird erstellt …' : '↓ Als Word herunterladen'}
            </button>
            {typeof download === 'object' && (
              <span role="alert" className="text-xs" style={{ color: 'var(--danger)' }}>
                {download.fehler}
              </span>
            )}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
            <GespeicherteVorschau backendId={offen.id} version={offen.version} />
          </div>
        </Modal>
      )}
    </section>
  )
}
