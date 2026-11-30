import { describe, it, expect, vi } from 'vitest'
import { KonfliktError, NichtGefundenError, wrap } from '../../src/http/fehler.js'

/** BE-18: shared error handling of all routers */
function antwort() {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res) }
  return res
}

class EigenerKonflikt extends Error {}
class KonfliktMitCode extends Error {
  code = 'email_vergeben'
}

const ausfuehren = async (fehler, optionen) => {
  const res = antwort()
  const next = vi.fn()
  await wrap('test', optionen)(async () => {
    throw fehler
  })({}, res, next)
  return { res, next }
}

describe('wrap() (BE-18)', () => {
  it('meldet Konflikte mit 409 – mit code nur, wenn der Fehler einen hat', async () => {
    let { res } = await ausfuehren(new KonfliktError('schon da', 'doppelt'))
    expect(res.status).toHaveBeenCalledWith(409)
    expect(res.json).toHaveBeenCalledWith({ error: 'conflict', code: 'doppelt', message: 'schon da' })

    ;({ res } = await ausfuehren(new EigenerKonflikt('Kennung vergeben'), { konflikt: [EigenerKonflikt] }))
    expect(res.json).toHaveBeenCalledWith({ error: 'conflict', message: 'Kennung vergeben' })

    ;({ res } = await ausfuehren(new KonfliktMitCode('E-Mail vergeben'), { konflikt: [KonfliktMitCode] }))
    expect(res.json).toHaveBeenCalledWith({ error: 'conflict', code: 'email_vergeben', message: 'E-Mail vergeben' })
  })

  it('meldet fehlende Objekte mit 404 und Datenbankfehler mit 503', async () => {
    let { res } = await ausfuehren(new NichtGefundenError('fehlt', 'nicht_da'))
    expect(res.status).toHaveBeenCalledWith(404)
    const konsole = vi.spyOn(console, 'error').mockImplementation(() => {})
    ;({ res } = await ausfuehren(Object.assign(new Error('weg'), { code: 'ECONNREFUSED' })))
    expect(res.status).toHaveBeenCalledWith(503)
    expect(res.json.mock.calls[0][0]).toMatchObject({ error: 'db_unavailable', details: 'ECONNREFUSED' })
    konsole.mockRestore()
  })

  it('reicht andere Fehler – auch eigene Konfliktklassen ohne Angabe – weiter (500)', async () => {
    const fehler = new EigenerKonflikt('unbekannt')
    const { res, next } = await ausfuehren(fehler)
    expect(res.status).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith(fehler)
  })
})
