import { useEffect, useRef, type ReactNode } from 'react'

type Props = {
  onClose: () => void
  children: ReactNode
}

/**
 * FE-44: the sidebar as an overlay on narrow screens (< 768 px). Opened with ☰ in the
 * header; closes after choosing a page, with Esc or a click next to it. Focus moves into
 * the menu and is kept there (Tab wraps), so keyboard and screen reader users stay in it.
 */
export function MobilMenue({ onClose, children }: Props) {
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const erstes = panel.current?.querySelector<HTMLElement>('nav button')
    erstes?.focus()

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !panel.current) return
      const fokussierbar = [...panel.current.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea')].filter((el) => !el.hasAttribute('disabled'))
      if (fokussierbar.length === 0) return
      const erstesEl = fokussierbar[0]
      const letztesEl = fokussierbar[fokussierbar.length - 1]
      if (event.shiftKey && document.activeElement === erstesEl) {
        event.preventDefault()
        letztesEl.focus()
      } else if (!event.shiftKey && document.activeElement === letztesEl) {
        event.preventDefault()
        erstesEl.focus()
      }
    }
    window.addEventListener('keydown', onKey, true)
    // The page behind must not scroll while the menu is open
    const vorher = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = vorher
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex md:hidden">
      <div ref={panel} id="mobil-menue" role="dialog" aria-modal="true" aria-label="Menü" className="relative flex h-full max-w-[85vw] overflow-y-auto shadow-xl">
        {children}
      </div>
      <button type="button" aria-label="Menü schließen" className="flex-1 h-full cursor-default" style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)' }} onClick={onClose} />
    </div>
  )
}
