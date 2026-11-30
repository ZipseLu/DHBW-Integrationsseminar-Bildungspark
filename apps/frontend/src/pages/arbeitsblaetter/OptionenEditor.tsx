import { useEffect, useRef, useState } from 'react'
import type { Aufgabe } from '@/lib/api'
import { LIMITS, TYPEN_MIT_OPTIONEN, teilePaar } from '@/lib/arbeitsblattBearbeiten'

type Props = {
  aufgabe: Aufgabe
  /** 1-based number of the task, used in the labels */
  nr: number
  onChange: (optionen: string[]) => void
}

const feldStil = { backgroundColor: 'var(--background)', border: '1px solid var(--border)', color: 'var(--foreground)' }
const knopfStil = { border: '1px solid var(--border)', color: 'var(--foreground)', backgroundColor: 'var(--card)' }

/** Texts per task type – the same string array means something different for each */
const TEXTE = {
  ankreuzen: { titel: 'Antwortmöglichkeiten', eintrag: 'Antwortmöglichkeit', neu: '+ Antwortmöglichkeit', hinweis: 'Welche richtig sind, steht in der Lösung.' },
  reihenfolge: { titel: 'Schritte', eintrag: 'Schritt', neu: '+ Schritt', hinweis: 'So stehen die Schritte auf dem Blatt. Die richtige Reihenfolge steht in der Lösung.' },
  zuordnen: { titel: 'Paare zum Zuordnen', eintrag: 'Paar', neu: '+ Paar', hinweis: 'Links und rechts gehören zusammen. Auf dem Blatt steht die rechte Seite versetzt.' },
} as const

/** "|" separates the two sides of a pair and must not appear inside one side */
const ohneTrenner = (wert: string) => wert.replace(/\|/g, '/')

/**
 * FE-26: edit the answer options of a task – checkbox options, order steps and
 * matching pairs. The API format stays a string array; pairs are "left | right".
 * Based on the draft by A. Mustajbegovic (branch feature/fe-26-antwortoptionen).
 */
export function OptionenEditor({ aufgabe, nr, onChange }: Props) {
  const optionen = aufgabe.optionen ?? []
  const [fokus, setFokus] = useState<number | null>(null)
  const felder = useRef<(HTMLInputElement | null)[]>([])

  // After "+ …" the cursor goes straight into the new field
  useEffect(() => {
    if (fokus === null) return
    felder.current[fokus]?.focus()
    setFokus(null)
  }, [fokus])

  if (!TYPEN_MIT_OPTIONEN.includes(aufgabe.typ)) return null
  const texte = TEXTE[aufgabe.typ as keyof typeof TEXTE]
  const paar = aufgabe.typ === 'zuordnen'

  const setze = (index: number, wert: string) => onChange(optionen.map((o, i) => (i === index ? wert : o)))
  const entferne = (index: number) => onChange(optionen.filter((_, i) => i !== index))
  const neu = () => {
    onChange([...optionen, paar ? '|' : ''])
    setFokus(optionen.length)
  }

  return (
    <fieldset className="flex flex-col gap-2 rounded p-2.5" style={{ backgroundColor: 'var(--muted)' }}>
      <legend className="sr-only">
        {texte.titel} Aufgabe {nr}
      </legend>
      <div className="text-xs font-medium" aria-hidden="true">
        {texte.titel}
      </div>
      {optionen.map((option, i) => {
        const [links, rechts] = teilePaar(option)
        return (
          <div key={i} className="flex items-center gap-2">
            {paar ? (
              <div className="flex-1 min-w-0 grid gap-2 items-center" style={{ gridTemplateColumns: '1fr auto 1fr' }}>
                <input
                  ref={(el) => {
                    felder.current[i] = el
                  }}
                  aria-label={`${texte.eintrag} ${i + 1} links, Aufgabe ${nr}`}
                  value={links}
                  maxLength={LIMITS.option}
                  onChange={(e) => setze(i, `${ohneTrenner(e.target.value)}|${rechts}`)}
                  className="w-full min-w-0 px-2.5 py-1.5 rounded text-sm"
                  style={feldStil}
                />
                <span aria-hidden="true" style={{ color: 'var(--muted-foreground)' }}>
                  ↔
                </span>
                <input
                  aria-label={`${texte.eintrag} ${i + 1} rechts, Aufgabe ${nr}`}
                  value={rechts}
                  maxLength={LIMITS.option}
                  onChange={(e) => setze(i, `${links}|${ohneTrenner(e.target.value)}`)}
                  className="w-full min-w-0 px-2.5 py-1.5 rounded text-sm"
                  style={feldStil}
                />
              </div>
            ) : (
              <input
                ref={(el) => {
                  felder.current[i] = el
                }}
                aria-label={`${texte.eintrag} ${i + 1}, Aufgabe ${nr}`}
                value={option}
                maxLength={LIMITS.option}
                onChange={(e) => setze(i, e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded text-sm"
                style={feldStil}
              />
            )}
            <button
              type="button"
              onClick={() => entferne(i)}
              aria-label={`${texte.eintrag} ${i + 1} von Aufgabe ${nr} entfernen`}
              title="Entfernen"
              className="text-xs px-2 py-1.5 rounded flex-shrink-0"
              style={knopfStil}
            >
              ✕
            </button>
          </div>
        )
      })}
      <div className="flex items-center gap-3 flex-wrap">
        <button
          type="button"
          onClick={neu}
          disabled={optionen.length >= LIMITS.optionenMax}
          aria-label={`${texte.neu.slice(2)} zu Aufgabe ${nr} hinzufügen`}
          className="text-xs px-2.5 py-1.5 rounded disabled:cursor-not-allowed disabled:opacity-50"
          style={knopfStil}
        >
          {texte.neu}
        </button>
        <span className="text-xs" style={{ color: 'var(--muted-foreground)' }}>
          {texte.hinweis} Mindestens {LIMITS.optionenMin}, höchstens {LIMITS.optionenMax}.
        </span>
      </div>
    </fieldset>
  )
}
