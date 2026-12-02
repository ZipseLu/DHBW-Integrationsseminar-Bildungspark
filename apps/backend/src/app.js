/**
 * Express-App.
 *
 * WICHTIG: Diese Datei startet KEINEN Server – sie exportiert nur die App.
 * Dadurch koennen Supertest-Tests die App im Speicher laden, ohne einen Port
 * zu belegen. Das `listen()` passiert ausschliesslich in `index.js`.
 */
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'

import { config, describeConfig } from './config.js'
import { healthRouter } from './routes/health.js'
import { aiRouter } from './routes/ai.js'
import { arbeitsblattRouter } from './routes/arbeitsblatt.js'
import { createLehrplaeneRouter } from './routes/lehrplaene.js'
import { createArbeitsblaetterRouter } from './routes/arbeitsblaetter.js'
import { createTeilnehmendeRouter } from './routes/teilnehmende.js'
import { createBenutzerRouter } from './routes/benutzer.js'
import { createAuthRouter } from './routes/auth.js'
import { createEinstellungenRouter } from './routes/einstellungen.js'
import { createZuordnungenRouter } from './routes/zuordnungen.js'
import { authentifiziere, erfordereAnmeldung } from './auth/anmeldung.js'
import { createUploadsRouter } from './routes/uploads.js'
import { webSearchRouter } from './routes/web-search.js'
import { createRequestLogger } from './http/request-logger.js'
import { createDashboardRouter } from './routes/dashboard.js'

export function createApp() {
  const app = express()

  app.disable('x-powered-by')
  app.use(helmet())

  app.use(
    cors({
      origin(origin, callback) {
        // Kein Origin = curl / Server-zu-Server / Healthcheck -> erlauben
        if (!origin) return callback(null, true)
        if (config.cors.origins.includes(origin)) return callback(null, true)
        return callback(new Error(`CORS nicht erlaubt: ${origin}`))
      },
      credentials: true,
    }),
  )

  app.use(express.json({ limit: '2mb' }))
  app.use(express.urlencoded({ extended: true }))

  if (!config.isTest) {
    app.use(createRequestLogger(config.env))
  }

  app.use('/api/health', healthRouter)
  // Login (BE-01) – vor der Token-Prüfung, damit die Anmeldung auch mit einem abgelaufenen
  // Token im Browser klappt; GET /api/auth/me und PUT /api/auth/passwort (FE-45) prüfen
  // das Token in der Route selbst.
  app.use('/api/auth', createAuthRouter())
  // BE-06: from here on every route requires a valid Bearer token – without a token or
  // with an invalid one the answer is 401. A valid token sets req.benutzer = { id, rolle, name };
  // the routers check roles themselves (src/auth/rollen.js).
  app.use(authentifiziere, erfordereAnmeldung)

  // Spezifischere Route zuerst, damit /api/ai/arbeitsblatt nicht im aiRouter landet
  app.use('/api/ai/arbeitsblatt', arbeitsblattRouter)
  app.use('/api/ai', aiRouter)
  app.use('/api/lehrplaene', createLehrplaeneRouter())
  // Gespeicherte Arbeitsblaetter (MySQL) – ohne DB antworten die Routen mit 503
  app.use('/api/arbeitsblaetter', createArbeitsblaetterRouter())
  // Zuordnungen und Lernstand (BE-04) vor den Profilen: /lernstand und /:kennung/zuordnungen…,
  // alles andere unter /api/teilnehmende geht an den Teilnehmenden-Router weiter
  app.use('/api/teilnehmende', createZuordnungenRouter())
  // Teilnehmende mit Lernweg (MySQL, BE-02) – ohne DB ebenfalls 503
  app.use('/api/teilnehmende', createTeilnehmendeRouter())
  // Staff accounts (table users, BE-03) – admins only
  app.use('/api/benutzer', createBenutzerRouter())
  // Per-account UI settings (FE-20) – always those of the logged-in account
  app.use('/api/einstellungen', createEinstellungenRouter())
  // Uploaded worksheets (table uploads) – raw file body up to 20 MB, parsed inside the router
  app.use('/api/uploads', createUploadsRouter())
  // Kennzahlen und letzte Aktivitäten für FE-06 (BE-07)
  app.use('/api/dashboard', createDashboardRouter())

  // Websuche nach Arbeitsblättern (DuckDuckGo-Scraping ohne Key, oder Mock)
  app.use('/api/web-search', webSearchRouter)

  // 404 fuer alles Unbekannte
  app.use((req, res) => {
    res.status(404).json({
      error: 'not_found',
      message: `Route ${req.method} ${req.originalUrl} existiert nicht`,
    })
  })

  // Zentrale Fehlerbehandlung (4 Parameter = Error-Handler in Express)
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    const status = err.status ?? 500
    if (status >= 500) console.error(`[error] HTTP ${status}`)
    res.status(status).json({
      error: err.code ?? 'internal_error',
      message: status >= 500 ? 'Interner Serverfehler' : err.message,
    })
  })

  return app
}

export { describeConfig }
