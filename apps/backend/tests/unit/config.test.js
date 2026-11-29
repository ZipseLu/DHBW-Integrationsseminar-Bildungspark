import { describe, it, expect } from 'vitest'
import { config, describeConfig, pruefeProduktionsKonfiguration } from '../../src/config.js'

describe('config', () => {
  it('liefert einen numerischen Port', () => {
    expect(typeof config.port).toBe('number')
    expect(config.port).toBeGreaterThan(0)
  })

  it('normalisiert CORS_ORIGINS zu einem Array ohne Leerstrings', () => {
    expect(Array.isArray(config.cors.origins)).toBe(true)
    expect(config.cors.origins.every((origin) => origin.length > 0)).toBe(true)
  })

  it('faellt auf sinnvolle Defaults zurueck, wenn nichts gesetzt ist', () => {
    // Die Testumgebung setzt bewusst nichts – hier darf nichts "undefined" sein.
    expect(config.db.host).toBeTruthy()
    expect(config.db.database).toBeTruthy()
    expect(config.ai.provider).toBeTruthy()
  })
})

describe('describeConfig()', () => {
  it('gibt niemals Secrets preis', () => {
    const described = describeConfig()

    const serialised = JSON.stringify(described)
    expect(serialised).not.toContain('ai-gemini-key-literal')
    // Passwoerter/Keys duerfen nicht im Output stehen
    expect(Object.keys(described)).not.toContain('password')
    expect(Object.keys(described)).not.toContain('jwtSecret')
  })

  it('meldet, ob ein KI-Provider konfiguriert ist', () => {
    expect(typeof describeConfig().aiConfigured).toBe('boolean')
  })
})

describe('pruefeProduktionsKonfiguration() (OPS-10)', () => {
  it('lehnt in Produktion fehlende und bekannte Entwicklungs-Passwörter ab', () => {
    for (const dbPassword of ['', 'bildungspark-dev', 'root-dev', '<eigenes-passwort>']) {
      expect(() => pruefeProduktionsKonfiguration({ env: 'production', dbPassword }), dbPassword).toThrow(/DB_PASSWORD/)
    }
  })

  it('lässt eigene Passwörter in Produktion und alles in der Entwicklung zu', () => {
    expect(() => pruefeProduktionsKonfiguration({ env: 'production', dbPassword: 'ein-eigenes-langes-Passwort-2026' })).not.toThrow()
    expect(() => pruefeProduktionsKonfiguration({ env: 'development', dbPassword: 'bildungspark-dev' })).not.toThrow()
    expect(() => pruefeProduktionsKonfiguration({ env: 'test', dbPassword: '' })).not.toThrow()
  })
})
