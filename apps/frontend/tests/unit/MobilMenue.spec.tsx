import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'

/**
 * FE-44: on smartphones the sidebar is hidden and opened as an overlay via ☰ in the header.
 * jsdom has no media queries, so the tests check the classes and the behaviour of the overlay.
 */

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'db_unavailable', message: 'nicht verfügbar' }), { status: 503, headers: { 'Content-Type': 'application/json' } })))
})

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.style.overflow = ''
})

function oeffneMenue() {
  const knopf = screen.getByRole('button', { name: 'Menü öffnen' })
  knopf.focus()
  fireEvent.click(knopf)
  return screen.getByRole('dialog', { name: 'Menü' })
}

describe('Menü auf dem Smartphone', () => {
  it('zeigt ☰ nur auf schmalen Bildschirmen und die Seitenleiste nur ab md', () => {
    render(<App />)
    const knopf = screen.getByRole('button', { name: 'Menü öffnen' })
    expect(knopf).toHaveClass('md:hidden')
    expect(knopf).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('navigation', { name: 'Hauptnavigation' }).closest('.hidden.md\\:flex')).not.toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Menü' })).not.toBeInTheDocument()
  })

  it('öffnet das Menü mit dem Fokus auf dem ersten Eintrag', () => {
    render(<App />)
    const dialog = oeffneMenue()
    expect(screen.getByRole('button', { name: 'Menü öffnen' })).toHaveAttribute('aria-expanded', 'true')
    const nav = within(dialog).getByRole('navigation', { name: 'Hauptnavigation' })
    expect(nav.querySelector('button')).toHaveFocus()
    // Only one navigation while the overlay is open
    expect(screen.getAllByRole('navigation', { name: 'Hauptnavigation' })).toHaveLength(1)
    expect(document.body.style.overflow).toBe('hidden')
  })

  it('wechselt die Seite und schließt das Menü', () => {
    render(<App />)
    const dialog = oeffneMenue()
    fireEvent.click(within(dialog).getByRole('button', { name: /Teilnehmende/ }))
    expect(screen.queryByRole('dialog', { name: 'Menü' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Teilnehmende' })).toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
  })

  it('schließt mit Esc und gibt den Fokus an ☰ zurück', () => {
    render(<App />)
    oeffneMenue()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Menü' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Menü öffnen' })).toHaveFocus()
  })

  it('schließt mit einem Klick neben das Menü', () => {
    render(<App />)
    oeffneMenue()
    fireEvent.click(screen.getByRole('button', { name: 'Menü schließen' }))
    expect(screen.queryByRole('dialog', { name: 'Menü' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeInTheDocument()
  })

  it('hält den Fokus mit Tab im Menü', () => {
    render(<App onLogout={() => {}} />)
    const dialog = oeffneMenue()
    const knoepfe = within(dialog).getAllByRole('button')
    const letzter = knoepfe[knoepfe.length - 1]
    letzter.focus()
    fireEvent.keyDown(letzter, { key: 'Tab' })
    expect(knoepfe[0]).toHaveFocus()
    fireEvent.keyDown(knoepfe[0], { key: 'Tab', shiftKey: true })
    expect(letzter).toHaveFocus()
  })

  it('meldet auch aus dem Menü heraus ab', () => {
    const onLogout = vi.fn()
    render(<App onLogout={onLogout} />)
    const dialog = oeffneMenue()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abmelden' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog', { name: 'Menü' })).not.toBeInTheDocument()
  })

  it('kürzt „Arbeitsblatt erstellen“ auf dem Smartphone, der Name bleibt gleich', () => {
    render(<App />)
    const erstellen = screen.getByRole('button', { name: 'Arbeitsblatt erstellen' })
    expect(within(erstellen).getByText('Neu')).toHaveClass('sm:hidden')
  })
})
