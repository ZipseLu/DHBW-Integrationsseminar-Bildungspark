import { formatHeaderDate } from '@/lib/date'

type Props = {
  title: string
  onCreate: () => void
  /** FE-44: ☰ on narrow screens; without it no menu button is shown */
  onMenu?: () => void
  menueOffen?: boolean
}

export function Header({ title, onCreate, onMenu, menueOffen = false }: Props) {
  return (
    <header
      className="flex items-center justify-between gap-3 px-4 md:px-8 py-3 md:py-4"
      style={{ borderBottom: '1px solid var(--border)', backgroundColor: 'var(--card)' }}
    >
      <div className="flex items-center gap-3 min-w-0">
        {onMenu && (
          <button
            type="button"
            onClick={onMenu}
            aria-label="Menü öffnen"
            aria-expanded={menueOffen}
            aria-controls="mobil-menue"
            className="md:hidden flex-shrink-0 w-10 h-10 rounded flex items-center justify-center text-xl"
            style={{ border: '1px solid var(--border)', color: 'var(--foreground)' }}
          >
            <span aria-hidden="true">☰</span>
          </button>
        )}
        <div className="min-w-0">
          <h1 className="font-display text-xl md:text-2xl font-semibold truncate" style={{ color: 'var(--foreground)' }}>
            {title}
          </h1>
          <div className="text-xs mt-0.5 font-mono truncate" style={{ color: 'var(--muted-foreground)' }}>
            {formatHeaderDate(new Date())}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 flex-shrink-0">
        <button
          type="button"
          className="text-sm px-3 md:px-4 py-2 rounded font-medium transition-opacity hover:opacity-90 whitespace-nowrap"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-foreground)' }}
          onClick={onCreate}
          aria-label="Arbeitsblatt erstellen"
        >
          {/* FE-44: short label on phones, the full one from 640 px */}
          <span aria-hidden="true">+ </span>
          <span className="hidden sm:inline">Arbeitsblatt erstellen</span>
          <span className="sm:hidden">Neu</span>
        </button>
      </div>
    </header>
  )
}
