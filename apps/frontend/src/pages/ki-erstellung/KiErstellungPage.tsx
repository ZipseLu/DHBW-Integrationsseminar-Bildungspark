import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { erwartungenAusVorlage } from '@/lib/vorlage'
import { stufeTextVar } from '@/lib/settings'
import { CloseButton, SlideOver } from '@/components/SlideOver'
import { FormatPicker, LevelPicker, SpracheToggle, StufenHinweis } from '@/components/Pickers'
import { GenerateButton, VariantSummary } from '@/components/VariantSummary'
import { BERUFSBILDER, LEVEL_STYLES, formatOption } from '@/data/constants'
import { TRANSFORM_PREVIEWS } from '@/data/previews'
import { CURRENT_USER } from '@/data/users'
import { WORKSHEETS } from '@/data/worksheets'
import {
  ApiError,
  fetchLehrplaene,
  generateArbeitsblatt,
  lernzielFromWorksheet,
  saveArbeitsblatt,
  type Arbeitsblatt,
  type ArbeitsblattResult,
  type LernzielInput,
} from '@/lib/api'
import { unterscheidbarerTitel } from '@/lib/arbeitsblattTitel'
import { useBerufsfelder } from '@/lib/berufsfelder'
import type { KiVorauswahl } from '@/lib/lehrplaene'
import { toggleKeepOne, variantenLabel } from '@/lib/selection'
import type { Format, Level, Sprache } from '@/types'
import { GeneratedWorksheetCard, type SpeicherZustand } from './GeneratedWorksheetCard'
import { WebSearchSection, type WebVorlage } from './WebSearchSection'
import { PassendeArbeitsblaetter } from '@/components/PassendeArbeitsblaetter'
import { WorksheetEditor } from '../arbeitsblaetter/WorksheetEditor'
import type { KiStand } from '@/components/VerlassenDialog'

const labelClass = 'block text-xs font-medium mb-1.5'
const inputStyle = { border: '1px solid var(--border)', backgroundColor: 'var(--background)', color: 'var(--foreground)' }

/** Ein waehlbares Lernziel: aus dem Lehrplan-Import oder aus den lokalen Beispieldaten */
type LernzielOption = LernzielInput & { key: string; kurztitel: string }

const kurz = (text: string, max = 70) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/**
 * Default search term for the web search: the learning goal as shown in the list, without
 * "Baustein n". Long imported titles are cut at a word boundary instead of mid-word with "…".
 */
function suchbegriffAusLernziel(l: Pick<LernzielOption, 'titel' | 'kurztitel'>, max = 80): string {
  if (!l.kurztitel.endsWith('…')) return l.kurztitel
  const woerter: string[] = []
  for (const wort of l.titel.split(/\s+/)) {
    if ([...woerter, wort].join(' ').length > max) break
    woerter.push(wort)
  }
  // No dangling filler word at the end ("… Gefahrgutvorschriften und")
  while (woerter.length > 1 && FUELLWOERTER.has(woerter[woerter.length - 1].toLowerCase())) woerter.pop()
  return woerter.join(' ') || l.kurztitel.slice(0, -1)
}

const FUELLWOERTER = new Set(['und', 'oder', 'sowie', 'von', 'vom', 'mit', 'zu', 'zum', 'zur', 'der', 'die', 'das', 'den', 'des', 'für', 'nach', 'unter', 'bei', 'in', 'im', 'auf', 'an', 'am'])

/** Fallback ohne Import: die 12 Beispiel-Lernziele aus den Lehrplaenen */
const LOKALE_LERNZIELE: LernzielOption[] = WORKSHEETS.map((w) => ({ ...lernzielFromWorksheet(w), key: `lokal-${w.id}`, kurztitel: w.title }))

/** Eckdaten der letzten Generierung – bleiben stehen, auch wenn das Formular danach geaendert wird */
type Generated = {
  nr: number
  thema: string
  berufsbild: string
  sprache: Sprache
  lernziel: LernzielOption
  total: number
  /** FE-35: web search hit the variants were adapted from */
  vorlage?: { titel: string; url: string }
}

type Progress = { current: number; total: number; label: string }

type GenerationError = { message: string; variant: string; current: number; total: number }

/**
 * KI-Erstellung: Lernziel aus dem Lehrplan waehlen, Stufen und Formate
 * ankreuzen, Backend ruft je Variante Gemini auf (ohne Key: Mock).
 * Die Varianten werden nacheinander erzeugt, weil der Gemini-Free-Tier
 * nur wenige Anfragen pro Minute erlaubt.
 */
/** vorauswahl: Lernziel, das auf der Seite Lehrpläne mit "Arbeitsblatt daraus erstellen" gewählt wurde */
type KiErstellungProps = {
  vorauswahl?: KiVorauswahl | null
  /** FE-27: reports unsaved variants, so the app can ask before the page is left */
  onStand?: (stand: KiStand) => void
  /** FE-42: default levels, formats and language from the settings */
  vorgaben?: { stufen: readonly Level[]; formate: readonly Format[]; sprache: Sprache }
  /** Name of the logged-in person (FE-08); the backend takes the name from the token anyway */
  benutzerName?: string
}

export function KiErstellungPage({ vorauswahl = null, onStand, vorgaben, benutzerName = CURRENT_USER.name }: KiErstellungProps = {}) {
  // FE-05: an uploaded worksheet arrives as topic and as "Erwartungen" (the template text)
  const vorlage = vorauswahl?.vorlage ? erwartungenAusVorlage(vorauswahl.vorlage.name, vorauswahl.vorlage.text) : null
  const [thema, setThema] = useState(vorauswahl?.thema ?? '')
  const [erwartungen, setErwartungen] = useState(vorlage?.erwartungen ?? '')
  const [berufsbild, setBerufsbild] = useState(vorauswahl?.berufsfeld ?? BERUFSBILDER[0])
  const [lernzielKey, setLernzielKey] = useState<string | null>(null)
  const [katalog, setKatalog] = useState<LernzielOption[]>(LOKALE_LERNZIELE)
  const [katalogQuelle, setKatalogQuelle] = useState<'beispiele' | 'import'>('beispiele')
  // FE-42: preselection from the settings; FE-33: "Arbeitsblatt zuweisen" sets level and format of the person
  const [sprache, setSprache] = useState<Sprache>(vorgaben?.sprache ?? 'Leichte Sprache')
  const [levels, setLevels] = useState<Level[]>(vorauswahl?.stufe ? [vorauswahl.stufe] : [...(vorgaben?.stufen ?? ['A'])])
  const [formats, setFormats] = useState<Format[]>(vorauswahl?.format ? [vorauswahl.format] : [...(vorgaben?.formate ?? ['text'])])

  const [progress, setProgress] = useState<Progress | null>(null)
  const [results, setResults] = useState<ArbeitsblattResult[]>([])
  const [error, setError] = useState<GenerationError | null>(null)
  const [generated, setGenerated] = useState<Generated | null>(null)

  // Importierte Lehrplaene laden (GET /api/lehrplaene); ohne Import bleiben die Beispiel-Lernziele
  useEffect(() => {
    let active = true
    fetchLehrplaene()
      .then((liste) => {
        if (!active || liste.length === 0) return
        setKatalog(liste.map((l) => ({ ...l, key: `lehrplan-${l.id}`, kurztitel: kurz(l.titel) })))
        setKatalogQuelle('import')
      })
      .catch(() => {
        // Backend nicht erreichbar oder Fehler -> Beispiel-Lernziele bleiben
      })
    return () => {
      active = false
    }
  }, [])

  // FE-34: includes Berufsfelder of curricula added on the page Lehrpläne
  const berufsfelder = useBerufsfelder([berufsbild])
  // Lernziele des gewaehlten Berufsbilds
  const lernziele = katalog.filter((l) => l.berufsfeld === berufsbild)
  // Ohne eigene Auswahl: Vorauswahl aus den Lehrplaenen (gleiches Lernziel, sonst gleicher Baustein)
  const vorausgewaehlt =
    vorauswahl && vorauswahl.berufsfeld === berufsbild && vorauswahl.baustein !== undefined
      ? (lernziele.find((l) => l.baustein === vorauswahl.baustein && l.titel === vorauswahl.titel) ?? lernziele.find((l) => l.baustein === vorauswahl.baustein))
      : undefined
  const lernziel = lernziele.find((l) => l.key === lernzielKey) ?? vorausgewaehlt ?? lernziele[0] ?? null
  const running = progress !== null

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    await generiere(levels, formats, erwartungen.trim())
  }

  /** FE-35: adapt a web search hit – its text goes into the prompt like an uploaded template (FE-05) */
  async function ausWebVorlage(vorlage: WebVorlage, webLevels: Level[], webFormats: Format[]) {
    const { erwartungen: vorlageErwartungen } = erwartungenAusVorlage(vorlage.titel, vorlage.text)
    await generiere(webLevels, webFormats, vorlageErwartungen, { titel: vorlage.titel, url: vorlage.url })
  }

  async function generiere(gewaehlteLevels: Level[], gewaehlteFormats: Format[], trimmedErwartungen: string, vorlage?: Generated['vorlage']) {
    if (!lernziel || running) return

    const variants = gewaehlteLevels.flatMap((level) => gewaehlteFormats.map((format) => ({ level, format })))
    const snapshot: Generated = { nr: (generated?.nr ?? 0) + 1, thema: thema.trim(), berufsbild, sprache, lernziel, total: variants.length, vorlage }
    const { key: _key, kurztitel: _kurztitel, ...request } = lernziel

    setResults([])
    setError(null)
    setGenerated(snapshot)

    for (let index = 0; index < variants.length; index += 1) {
      const { level, format } = variants[index]
      const label = `${level} ${LEVEL_STYLES[level].label} · ${formatOption(format).label}`
      setProgress({ current: index + 1, total: variants.length, label })

      try {
        const result = await generateArbeitsblatt({
          lernziel: request,
          stufe: level,
          format,
          sprache,
          thema: snapshot.thema || undefined,
          erwartungen: trimmedErwartungen || undefined,
        })
        setResults((prev) => [...prev, result])
      } catch (caught) {
        const message = caught instanceof ApiError ? caught.message : 'Unbekannter Fehler bei der Generierung.'
        setError({ message, variant: label, current: index + 1, total: variants.length })
        break
      }
    }

    setProgress(null)
  }

  const trimmedErwartungen = erwartungen.trim()

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-lg p-6" style={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)' }}>
        <div className="flex items-center gap-2 mb-5">
          <span className="text-lg" style={{ color: 'var(--accent-text)' }} aria-hidden="true">
            ✦
          </span>
          <h2 className="font-display text-xl font-semibold">Neues Arbeitsblatt mit KI erstellen</h2>
        </div>

        {vorauswahl?.vorlage && (
          <div className="text-xs px-3 py-2 rounded mb-4" style={{ backgroundColor: '#DCEAF7', color: '#1A3A5C' }} role="note">
            📄 Vorlage „{vorauswahl.vorlage.name}“ übernommen: Der Text steht unter „Erwartungen an das Arbeitsblatt“
            {vorlage?.gekuerzt ? ' (gekürzt auf 2000 Zeichen – mehr nimmt die KI-Schnittstelle nicht an)' : ''}.{' '}
            {vorauswahl.baustein !== undefined ? 'Lernziel ist vorausgewählt – bitte Stufen und Formate wählen.' : 'Bitte noch das passende Lernziel wählen.'}
          </div>
        )}

        {vorauswahl?.stufe && !vorauswahl.vorlage && (
          <div className="text-xs px-3 py-2 rounded mb-4" style={{ backgroundColor: '#DCEAF7', color: '#1A3A5C' }} role="note">
            Für die Zuweisung vorausgewählt: {vorauswahl.berufsfeld} · Stufe {vorauswahl.stufe}
            {vorauswahl.format ? ` · ${formatOption(vorauswahl.format)?.label ?? vorauswahl.format}` : ''}. Bitte noch das passende Lernziel wählen.
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="ki-berufsbild" className={labelClass} style={{ color: 'var(--muted-foreground)' }}>
                Berufsfeld
              </label>
              <select
                id="ki-berufsbild"
                value={berufsbild}
                onChange={(e) => {
                  setBerufsbild(e.target.value)
                  setLernzielKey(null)
                }}
                className="w-full px-3 py-2.5 rounded text-sm outline-none"
                style={inputStyle}
              >
                {berufsfelder.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ki-lernziel" className={labelClass} style={{ color: 'var(--muted-foreground)' }}>
                Lernziel aus dem Lehrplan
              </label>
              <select
                id="ki-lernziel"
                value={lernziel?.key ?? ''}
                onChange={(e) => setLernzielKey(e.target.value)}
                disabled={lernziele.length === 0}
                className="w-full px-3 py-2.5 rounded text-sm outline-none disabled:opacity-50"
                style={inputStyle}
              >
                {lernziele.length === 0 && <option value="">– keine Lehrpläne hinterlegt –</option>}
                {lernziele.map((l) => (
                  <option key={l.key} value={l.key}>
                    Baustein {l.baustein} · {l.kurztitel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {lernziel ? (
            <div className="text-xs -mt-2" style={{ color: 'var(--muted-foreground)' }}>
              Lehrplan: {lernziel.ausbildungsbaustein} · Lernziel: {lernziel.titel}
              <span>
                {' '}
                · Quelle: {katalogQuelle === 'import' ? `${katalog.length} importierte Lernziele` : `${katalog.length} Beispiel-Lernziele`}
              </span>
            </div>
          ) : (
            <div className="text-xs -mt-2 px-3 py-2 rounded" style={{ backgroundColor: '#FFF3CD', color: '#7A5C00' }} role="note">
              Für dieses Berufsfeld sind noch keine Lehrpläne hinterlegt. Bitte ein Berufsfeld mit Lehrplan wählen (Lagerlogistik, Gastronomie oder Metalltechnik).
            </div>
          )}

          <div>
            <label htmlFor="ki-thema" className={labelClass} style={{ color: 'var(--muted-foreground)' }}>
              Thema / Titel <span className="font-normal">(optional)</span>
            </label>
            <input
              id="ki-thema"
              type="text"
              placeholder="z.B. Sicherheitsregeln beim Gabelstapler"
              value={thema}
              onChange={(e) => setThema(e.target.value)}
              className="w-full px-3 py-2.5 rounded text-sm outline-none"
              style={inputStyle}
            />
          </div>

          <div>
            <label htmlFor="ki-erwartungen" className={labelClass} style={{ color: 'var(--muted-foreground)' }}>
              Erwartungen an das Arbeitsblatt <span className="font-normal">(optional)</span>
            </label>
            <textarea
              id="ki-erwartungen"
              placeholder={'Was sollen die Teilnehmer lernen oder üben?\nWelche Schwerpunkte sind wichtig?\nGibt es besondere Anforderungen?'}
              value={erwartungen}
              onChange={(e) => setErwartungen(e.target.value)}
              rows={4}
              className="w-full px-3 py-2.5 rounded text-sm outline-none resize-none"
              style={{ ...inputStyle, lineHeight: 1.6 }}
            />
            <div className="text-xs mt-1" style={{ color: 'var(--muted-foreground)' }}>
              Je detaillierter die Beschreibung, desto passgenauer das Ergebnis. Beides geht als Zusatzwunsch in den Prompt.
            </div>
          </div>

          {/* FE-19: worksheets that already exist for this module – before generating a new one */}
          {lernziel && (
            <PassendeArbeitsblaetter
              berufsfeld={lernziel.berufsfeld}
              ausbildungsbaustein={lernziel.ausbildungsbaustein}
              lernziel={lernziel.titel}
              stufen={levels}
              beschreibung={`Zum Baustein „${lernziel.ausbildungsbaustein}“ – gleiches Lernziel und gewählte Stufen zuerst`}
            />
          )}

          <WebSearchSection
            thema={thema}
            vorschlag={lernziel ? suchbegriffAusLernziel(lernziel) : ''}
            onAnpassen={lernziel ? (vorlage, webLevels, webFormats) => void ausWebVorlage(vorlage, webLevels, webFormats) : undefined}
            generierungLaeuft={running}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className={labelClass} style={{ color: 'var(--muted-foreground)' }}>
                Niveaustufen <span className="font-normal">(mehrere möglich)</span>
              </div>
              <LevelPicker size="compact" selected={levels} onToggle={(l) => setLevels((prev) => toggleKeepOne(prev, l))} />
              <StufenHinweis />
            </div>
            <div>
              <div className={labelClass} style={{ color: 'var(--muted-foreground)' }}>
                Sprachformat
              </div>
              <SpracheToggle value={sprache} onChange={setSprache} />
            </div>
          </div>

          <div>
            <div className={`${labelClass} mb-2`} style={{ color: 'var(--muted-foreground)' }}>
              Barrierefreiheits-Formate <span className="font-normal">(mehrere möglich)</span>
            </div>
            <FormatPicker selected={formats} onToggle={(f) => setFormats((prev) => toggleKeepOne(prev, f))} />
          </div>

          <VariantSummary
            levels={levels}
            formats={formats}
            extras={
              <>
                {' · '}
                <strong style={{ color: 'var(--foreground)' }}>{berufsbild}</strong>
                {' · '}
                <strong style={{ color: 'var(--foreground)' }}>{sprache}</strong>
              </>
            }
          >
            {lernziel && (
              <div style={{ color: 'var(--foreground)' }}>
                Lernziel: <span style={{ color: 'var(--muted-foreground)' }}>{lernziel.kurztitel}</span>
              </div>
            )}
            {trimmedErwartungen && (
              <div style={{ color: 'var(--foreground)' }}>
                Erwartungen:{' '}
                <span style={{ color: 'var(--muted-foreground)', fontStyle: 'italic' }}>
                  {trimmedErwartungen.slice(0, 80)}
                  {trimmedErwartungen.length > 80 ? '…' : ''}
                </span>
              </div>
            )}
          </VariantSummary>

          {lernziel ? (
            <GenerateButton
              type="submit"
              running={running}
              count={levels.length * formats.length}
              verb="generieren"
              runningText={progress ? `Variante ${progress.current} von ${progress.total} wird erstellt…` : 'Wird generiert…'}
            />
          ) : (
            <button
              type="button"
              disabled
              className="flex items-center justify-center gap-2 px-5 py-3 rounded font-medium text-sm opacity-50 cursor-not-allowed"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-foreground)' }}
            >
              ✦ Generieren nicht möglich – kein Lehrplan für dieses Berufsfeld
            </button>
          )}

          {progress && (
            <div className="flex flex-col gap-1">
              <div className="text-xs font-mono" style={{ color: 'var(--muted-foreground)' }} role="status">
                Variante {progress.current} von {progress.total} … {progress.label}
              </div>
              {/* key: the timer starts again for every variant */}
              <Wartezeit key={progress.current} />
            </div>
          )}
        </form>
      </section>

      {generated && (
        <GeneratedVariants
          scrollen={Boolean(generated.vorlage)}
          key={generated.nr}
          generated={generated}
          results={results}
          progress={progress}
          error={error}
          erstelltVon={benutzerName}
          onStand={onStand}
        />
      )}
    </div>
  )
}

type PreviewTarget = { level: Level; format: Format }

/** FE-24: one variant takes 20 s to 2 min (QS-04); after this many seconds the hint changes */
export const LANGE_WARTEZEIT_SEK = 60

/** "0:07", "1:05" */
export function formatWartezeit(sekunden: number): string {
  return `${Math.floor(sekunden / 60)}:${String(sekunden % 60).padStart(2, '0')}`
}

export function warteHinweis(sekunden: number): string {
  return sekunden >= LANGE_WARTEZEIT_SEK
    ? 'Die KI braucht gerade länger als üblich – bitte warten und die Seite nicht neu laden.'
    : 'Eine Variante dauert meist 20 Sekunden bis 2 Minuten.'
}

/**
 * Elapsed time of the current variant, so nobody clicks again or leaves the page.
 * The ticking seconds are hidden from screen readers (they would be announced every second);
 * the hint text is enough for them.
 */
function Wartezeit() {
  const [sekunden, setSekunden] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const timer = setInterval(() => setSekunden(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="text-xs flex items-center gap-2" style={{ color: 'var(--muted-foreground)' }} data-testid="wartezeit">
      <span className="font-mono tabular-nums" aria-hidden="true">
        ⏱ {formatWartezeit(sekunden)}
      </span>
      <span>{warteHinweis(sekunden)}</span>
    </div>
  )
}

type GeneratedVariantsProps = {
  /** FE-35: scroll the variants into view (they appear far below the web search) */
  scrollen?: boolean
  generated: Generated
  results: ArbeitsblattResult[]
  progress: Progress | null
  error: GenerationError | null
  /** Name der angemeldeten Person – steht als Ersteller im Verlauf */
  erstelltVon: string
  onStand?: (stand: KiStand) => void
}

const fehlerText = (caught: unknown) => (caught instanceof ApiError ? caught.message : 'Unbekannter Fehler beim Speichern.')

function GeneratedVariants({ scrollen = false, generated, results: generiert, progress, error, erstelltVon, onStand }: GeneratedVariantsProps) {
  const finished = progress === null
  // FE-35: content edited after saving replaces the generated content of that variant
  const [ueberarbeitet, setUeberarbeitet] = useState<Record<number, Arbeitsblatt>>({})
  const results = generiert.map((r, index) => (ueberarbeitet[index] ? { ...r, worksheet: ueberarbeitet[index] } : r))
  const anyMocked = results.some((r) => r.meta.mocked)
  const stufen = [...new Set(results.map((r) => r.worksheet.stufe))]
  const [preview, setPreview] = useState<PreviewTarget | null>(null)
  const [bearbeiten, setBearbeiten] = useState<{ index: number; id: string } | null>(null)
  const bereichRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (scrollen) bereichRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }, [scrollen])

  // FE-02: Speicherstand je Variante (Index in `results`). Die Ref spiegelt den State,
  // damit „Alle speichern" beim Durchlaufen immer den aktuellen Stand sieht.
  const [speicher, setSpeicher] = useState<Record<number, SpeicherZustand>>({})
  const speicherRef = useRef<Record<number, SpeicherZustand>>({})
  // Varianten einer Generierung gehören zusammen: das erste gespeicherte Blatt ist das Eltern-Blatt
  const elternIdRef = useRef<string | null>(null)
  const [alleLaeuft, setAlleLaeuft] = useState(false)

  function setZustand(index: number, zustand: SpeicherZustand) {
    speicherRef.current = { ...speicherRef.current, [index]: zustand }
    setSpeicher(speicherRef.current)
  }

  async function speichern(index: number): Promise<boolean> {
    const aktuell = speicherRef.current[index]
    if (aktuell?.art === 'gespeichert') return true
    if (aktuell?.art === 'speichert') return false
    const result = results[index]
    setZustand(index, { art: 'speichert' })
    try {
      const blatt = await saveArbeitsblatt({
        worksheet: { ...result.worksheet, titel: unterscheidbarerTitel(result.worksheet, results.map((r) => r.worksheet)) },
        meta: result.meta,
        erstelltVon,
        elternId: elternIdRef.current,
        notiz: generated.vorlage
          ? `KI-Erstellung aus Internet-Vorlage: ${generated.vorlage.url}`
          : generated.thema
            ? `KI-Erstellung: ${generated.thema}`
            : 'KI-Erstellung',
      })
      elternIdRef.current ??= blatt.id
      setZustand(index, { art: 'gespeichert', id: blatt.id })
      return true
    } catch (caught) {
      setZustand(index, { art: 'fehler', text: fehlerText(caught) })
      return false
    }
  }

  /** FE-35: editing works on the saved worksheet (new version), so an unsaved variant is saved first */
  async function oeffneBearbeiten(index: number) {
    if (!(await speichern(index))) return
    const zustand = speicherRef.current[index]
    if (zustand?.art === 'gespeichert') setBearbeiten({ index, id: zustand.id })
  }

  async function alleSpeichern() {
    setAlleLaeuft(true)
    // Nacheinander, damit das erste Blatt Eltern-Blatt der übrigen wird
    for (let index = 0; index < results.length; index += 1) {
      await speichern(index)
    }
    setAlleLaeuft(false)
  }

  const anzahlGespeichert = results.filter((_, index) => speicher[index]?.art === 'gespeichert').length
  const alleGespeichert = results.length > 0 && anzahlGespeichert === results.length

  // FE-27: tell the app how much would be lost when leaving the page. Layout effects run
  // in the same commit as the change, so a click right after saving already sees the new state.
  const ungespeichert = results.length - anzahlGespeichert
  useLayoutEffect(() => {
    onStand?.({ ungespeichert, laeuft: !finished })
  }, [onStand, ungespeichert, finished])
  useLayoutEffect(() => () => onStand?.({ ungespeichert: 0, laeuft: false }), [onStand])

  let status: string
  if (!finished) status = `Variante ${progress.current} von ${progress.total} wird erstellt…`
  else if (results.length === generated.total) status = `✓ ${variantenLabel(results.length)} erstellt`
  else status = `${results.length} von ${generated.total} Varianten erstellt`

  return (
    <section ref={bereichRef} className="rounded-lg overflow-hidden" style={{ border: '1px solid #2A7A4B' }} aria-label="Erstellte Varianten">
      <div className="px-5 py-3.5" style={{ backgroundColor: '#F0FBF4', borderBottom: '1px solid #C3E6CB' }}>
        <div className="text-sm font-semibold" style={{ color: '#1A5C32' }} role="status">
          {status}
        </div>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="text-xs font-mono mt-0.5" style={{ color: '#2A7A4B' }}>
            „{generated.thema || generated.lernziel.kurztitel}" · {generated.berufsbild} · {generated.sprache}
            {generated.vorlage && (
              <>
                {' · Vorlage: '}
                <a href={generated.vorlage.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                  {generated.vorlage.titel}
                </a>
              </>
            )}
          </div>
          {finished && results.length > 0 && (
            <div className="flex items-center gap-2">
              {anzahlGespeichert > 0 && !alleGespeichert && (
                <span className="text-xs font-mono" style={{ color: '#2A7A4B' }}>
                  {anzahlGespeichert} von {results.length} gespeichert
                </span>
              )}
              <button
                type="button"
                onClick={() => void alleSpeichern()}
                disabled={alleGespeichert || alleLaeuft}
                className="text-xs px-3 py-1.5 rounded font-medium disabled:opacity-70"
                style={{ backgroundColor: '#1A5C32', color: '#FFFFFF' }}
              >
                {alleGespeichert ? '✓ Alle in der Bibliothek' : alleLaeuft ? 'Wird gespeichert…' : '💾 Alle zur Bibliothek hinzufügen'}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="p-4 flex flex-col gap-5" style={{ backgroundColor: '#FFFFFF' }}>
        {anyMocked && (
          <div className="text-xs px-3 py-2 rounded" style={{ backgroundColor: '#FFF3CD', color: '#7A5C00' }} role="note">
            ⚠ Kein API-Key – Beispielantwort (Mock). Die KI ist auf dem Server noch nicht eingerichtet; das Blatt ist nur ein Muster.
          </div>
        )}

        {error && (
          <div className="text-xs px-3 py-2 rounded flex flex-col gap-1" style={{ backgroundColor: '#FAD9C8', color: '#7A2E00' }} role="alert">
            <div className="font-semibold">
              ✗ Fehler bei Variante {error.current} von {error.total} ({error.variant})
            </div>
            <div>{error.message}</div>
            {error.current < error.total && <div>Die übrigen Varianten wurden nicht erstellt.</div>}
            <div>Die Eingaben im Formular bleiben erhalten – einfach erneut auf „Generieren" klicken.</div>
          </div>
        )}

        {stufen.map((stufe) => {
          const s = LEVEL_STYLES[stufe]
          return (
            <div key={stufe} className="flex flex-col gap-3">
              <div className="flex items-baseline gap-2 pb-1" style={{ borderBottom: `1.5px solid ${s.text}` }}>
                <span className="text-sm font-mono font-bold" style={{ color: stufeTextVar(stufe) }}>
                  {stufe}
                </span>
                <span className="text-xs font-medium" style={{ color: stufeTextVar(stufe) }}>
                  {s.label}
                </span>
              </div>
              {results
                .map((result, index) => ({ result, index }))
                .filter(({ result }) => result.worksheet.stufe === stufe)
                .map(({ result, index }) => (
                  <GeneratedWorksheetCard
                    key={index}
                    result={result}
                    onVorschau={() => setPreview({ level: result.worksheet.stufe, format: result.worksheet.format })}
                    speicherZustand={speicher[index] ?? { art: 'offen' }}
                    onSpeichern={finished ? () => void speichern(index) : undefined}
                    onBearbeiten={finished ? () => void oeffneBearbeiten(index) : undefined}
                    ueberarbeitet={Boolean(ueberarbeitet[index])}
                  />
                ))}
            </div>
          )
        })}
      </div>

      {preview && <VariantPreview generated={generated} target={preview} onClose={() => setPreview(null)} />}
      {bearbeiten && (
        <VarianteBearbeiten
          id={bearbeiten.id}
          autor={erstelltVon}
          onSaved={(inhalt) => setUeberarbeitet((prev) => ({ ...prev, [bearbeiten.index]: inhalt }))}
          onClose={() => setBearbeiten(null)}
        />
      )}
    </section>
  )
}

/**
 * FE-35: edit a generated variant right here. It uses the editor of the library (FE-10),
 * which loads the saved worksheet and stores changes as a new version.
 */
function VarianteBearbeiten({ id, autor, onSaved, onClose }: { id: string; autor: string; onSaved: (inhalt: Arbeitsblatt) => void; onClose: () => void }) {
  const [ungespeichert, setUngespeichert] = useState(false)
  const schliessen = () => {
    if (ungespeichert && !window.confirm('Die Änderungen sind noch nicht gespeichert. Trotzdem schließen?')) return
    onClose()
  }
  return (
    <SlideOver label="Arbeitsblatt bearbeiten" width={560} onClose={schliessen}>
      <div className="px-6 py-4 flex items-center justify-between flex-shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
        <div>
          <h2 className="font-display text-lg font-semibold">Arbeitsblatt bearbeiten</h2>
          <div className="text-xs mt-0.5" style={{ color: 'var(--muted-foreground)' }}>
            Das Blatt ist in der Bibliothek gespeichert – Änderungen werden dort als neue Version abgelegt.
          </div>
        </div>
        <CloseButton onClick={schliessen} />
      </div>
      <div className="flex-1 overflow-auto px-6 py-5">
        <WorksheetEditor backendId={id} autor={autor} onDirtyChange={setUngespeichert} onSaved={(blatt) => onSaved(blatt.inhalt)} />
      </div>
    </SlideOver>
  )
}

function VariantPreview({ generated, target, onClose }: { generated: Generated; target: PreviewTarget; onClose: () => void }) {
  const s = LEVEL_STYLES[target.level]
  const opt = formatOption(target.format)
  const hinweise = TRANSFORM_PREVIEWS[target.level]

  return (
    <SlideOver label={`Vorschau ${generated.thema || 'Neues Arbeitsblatt'}`} width={480} onClose={onClose}>
      <div className="px-6 py-5 flex items-start justify-between flex-shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
        <div>
          <div className="text-xs font-mono mb-1" style={{ color: stufeTextVar(target.level) }}>
            {target.level} · {s.label} · {opt.icon} {opt.label}
          </div>
          <h2 className="font-display text-lg font-semibold leading-snug">{generated.thema || 'Neues Arbeitsblatt'}</h2>
          <div className="text-xs font-mono mt-1" style={{ color: 'var(--muted-foreground)' }}>
            {generated.berufsbild} · {generated.sprache}
          </div>
        </div>
        <CloseButton onClick={onClose} />
      </div>

      <div className="flex-1 overflow-auto px-6 py-5 flex flex-col gap-5">
        <div className="rounded px-3 py-2.5 text-sm leading-snug" style={{ backgroundColor: s.bg, color: s.text }}>
          {hinweise.hinweis}
        </div>
        <div>
          <div className="text-xs font-medium mb-2" style={{ color: 'var(--muted-foreground)' }}>
            Beispielaufgaben
          </div>
          <ol className="flex flex-col gap-2 pl-5 text-sm list-decimal">
            {hinweise.aufgaben.map((aufgabe) => (
              <li key={aufgabe}>{aufgabe}</li>
            ))}
          </ol>
        </div>
      </div>
    </SlideOver>
  )
}
