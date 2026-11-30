import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Fehlergrenze } from '@/components/Fehlergrenze'

/** FE-40: an error while a page renders shows a message instead of a white screen */
function Kaputt({ kaputt }: { kaputt: boolean }) {
  if (kaputt) throw new Error('Testfehler')
  return <p>Seite geht</p>
}

let konsole: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  // React and the boundary log the error – expected here, keep the test output clean
  konsole = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => konsole.mockRestore())

describe('Fehlergrenze (FE-40)', () => {
  it('zeigt die Seite, solange kein Fehler auftritt', () => {
    render(
      <Fehlergrenze onUebersicht={() => {}}>
        <Kaputt kaputt={false} />
      </Fehlergrenze>,
    )
    expect(screen.getByText('Seite geht')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('zeigt bei einem Fehler eine Meldung mit „Seite neu laden“ und „Zur Übersicht“', () => {
    const onUebersicht = vi.fn()
    const { rerender } = render(
      <Fehlergrenze onUebersicht={onUebersicht}>
        <Kaputt kaputt />
      </Fehlergrenze>,
    )
    const meldung = screen.getByRole('alert', { name: 'Fehler auf der Seite' })
    expect(meldung).toHaveTextContent('Diese Seite konnte nicht angezeigt werden')
    expect(meldung).toHaveTextContent('Ihre gespeicherten Daten sind nicht betroffen')
    expect(screen.getByRole('button', { name: 'Seite neu laden' })).toBeInTheDocument()
    expect(konsole).toHaveBeenCalledWith('[Fehlergrenze]', 'Testfehler', expect.any(String))

    // "Zur Übersicht" resets the boundary and navigates
    rerender(
      <Fehlergrenze onUebersicht={onUebersicht}>
        <Kaputt kaputt={false} />
      </Fehlergrenze>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Zur Übersicht' }))
    expect(onUebersicht).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Seite geht')).toBeInTheDocument()
  })
})
