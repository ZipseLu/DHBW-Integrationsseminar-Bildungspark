import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = {
  children: ReactNode
  /** Called by "Zur Übersicht" */
  onUebersicht: () => void
}

type State = { fehler: Error | null }

/**
 * FE-40: catches errors while a page renders, so the whole app does not turn white.
 * The sidebar stays usable; App.tsx gives every page its own key, so switching pages
 * starts again without the error. React only offers this as a class component.
 */
export class Fehlergrenze extends Component<Props, State> {
  state: State = { fehler: null }

  static getDerivedStateFromError(fehler: Error): State {
    return { fehler }
  }

  componentDidCatch(fehler: Error, info: ErrorInfo) {
    // Only the technical message and where it happened – no page content
    console.error('[Fehlergrenze]', fehler.message, info.componentStack?.split('\n').slice(0, 4).join('\n'))
  }

  render() {
    if (!this.state.fehler) return this.props.children
    return (
      <section role="alert" aria-label="Fehler auf der Seite" className="rounded-lg p-8 max-w-xl mx-auto mt-10 text-center flex flex-col items-center gap-4" style={{ backgroundColor: 'var(--card)', border: '1px solid var(--border)' }}>
        <div className="text-4xl" aria-hidden="true">
          ⚠
        </div>
        <h2 className="font-display text-xl font-semibold">Diese Seite konnte nicht angezeigt werden</h2>
        <p className="text-sm" style={{ color: 'var(--muted-foreground)' }}>
          Beim Anzeigen ist ein Fehler aufgetreten. Ihre gespeicherten Daten sind nicht betroffen. Laden Sie die Seite neu oder wechseln Sie zur Übersicht. Wenn der
          Fehler bleibt, melden Sie bitte, was Sie zuletzt getan haben.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded text-sm font-medium"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-foreground)' }}
          >
            Seite neu laden
          </button>
          <button
            type="button"
            onClick={() => {
              this.setState({ fehler: null })
              this.props.onUebersicht()
            }}
            className="px-4 py-2 rounded text-sm"
            style={{ border: '1px solid var(--border)' }}
          >
            Zur Übersicht
          </button>
        </div>
      </section>
    )
  }
}
