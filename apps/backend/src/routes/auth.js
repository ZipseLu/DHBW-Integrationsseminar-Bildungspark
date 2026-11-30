/**
 * Login routes (BE-01, MySQL, table `users`).
 *
 *   POST /api/auth/login      { email, passwort } -> { token, ablaufAm, benutzer }
 *   GET  /api/auth/me         own account (needs "Authorization: Bearer <token>")
 *   PUT  /api/auth/passwort   { altesPasswort, neuesPasswort } -> { ok: true } (FE-45)
 *
 * A wrong email and a wrong password get the same answer (401 anmeldung_fehlgeschlagen),
 * and an unknown email still runs one scrypt comparison – neither the message nor the
 * response time tells whether an account exists.
 * Logging out = the frontend discards the token; there is no server-side session.
 * Without a reachable MySQL: 503 db_unavailable. Details: docs/anmeldung-api.md
 */
import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { authentifiziere, erfordereAnmeldung } from '../auth/anmeldung.js'
import { LoginSchema, PasswortAendernSchema } from '../auth/schema.js'
import { erstelleToken } from '../auth/token.js'
import { hashPasswort, pruefePasswort } from '../benutzer/passwort.js'
import * as repo from '../benutzer/repository.js'
import { validationError, wrap as wrapFuer } from '../http/fehler.js'

const wrap = wrapFuer('auth')

// Hash of a random password, compared against when the email is unknown. Created once when the
// module loads, so even the first failed login takes as long as all the others.
const vergleichsHash = hashPasswort(randomUUID())
vergleichsHash.catch(() => {}) // a failure surfaces when awaited in the route, not as an unhandled rejection

const fehlgeschlagen = (res) =>
  res.status(401).json({ error: 'unauthorized', code: 'anmeldung_fehlgeschlagen', message: 'E-Mail-Adresse oder Passwort ist falsch' })

export function createAuthRouter() {
  const router = Router()

  router.post(
    '/login',
    wrap(async (req, res) => {
      const parsed = LoginSchema.safeParse(req.body ?? {})
      if (!parsed.success) return validationError(res, parsed.error, 'Anmeldung nicht möglich:')

      const konto = await repo.findForLogin(parsed.data.email)
      const passt = await pruefePasswort(parsed.data.passwort, konto?.passwortHash ?? (await vergleichsHash))
      if (!konto || !passt) return fehlgeschlagen(res)

      const { passwortHash: _hash, ...benutzer } = konto
      const { token, ablaufAm } = erstelleToken(benutzer)
      // The answer contains a credential – no browser or proxy may cache it
      res.set('Cache-Control', 'no-store')
      res.json({ token, ablaufAm, benutzer })
    }),
  )

  // This router is mounted in front of the global `authentifiziere` (app.js), so that a
  // login works even while the browser still holds an expired token – /me checks itself.
  router.get(
    '/me',
    authentifiziere,
    erfordereAnmeldung,
    wrap(async (req, res) => {
      const benutzer = await repo.findById(req.benutzer.id)
      if (!benutzer) {
        res.set('WWW-Authenticate', 'Bearer')
        return res.status(401).json({ error: 'unauthorized', code: 'konto_unbekannt', message: 'Das Konto existiert nicht mehr – bitte neu anmelden' })
      }
      res.json({ benutzer })
    }),
  )

  // FE-45: change the password of the signed-in account. The account comes from the
  // token only – the body cannot name another account. A wrong old password is a
  // 401 *about the password*, not about the token: the frontend keeps the session.
  router.put(
    '/passwort',
    authentifiziere,
    erfordereAnmeldung,
    wrap(async (req, res) => {
      const parsed = PasswortAendernSchema.safeParse(req.body ?? {})
      if (!parsed.success) return validationError(res, parsed.error, 'Passwort ändern nicht möglich:')

      const konto = await repo.findForPasswortAenderung(req.benutzer.id)
      if (!konto) {
        res.set('WWW-Authenticate', 'Bearer')
        return res.status(401).json({ error: 'unauthorized', code: 'konto_unbekannt', message: 'Das Konto existiert nicht mehr – bitte neu anmelden' })
      }

      const passt = await pruefePasswort(parsed.data.altesPasswort, konto.passwortHash)
      if (!passt) {
        // Kein WWW-Authenticate: das Token ist gültig, nur das alte Passwort stimmt nicht.
        return res.status(401).json({ error: 'unauthorized', code: 'altes_passwort_falsch', message: 'Das aktuelle Passwort ist falsch.' })
      }

      const aktualisiert = await repo.update(req.benutzer.id, { passwort: parsed.data.neuesPasswort })
      if (!aktualisiert) {
        res.set('WWW-Authenticate', 'Bearer')
        return res.status(401).json({ error: 'unauthorized', code: 'konto_unbekannt', message: 'Das Konto existiert nicht mehr – bitte neu anmelden' })
      }

      res.set('Cache-Control', 'no-store')
      res.json({ ok: true, message: 'Das Passwort wurde geändert.' })
    }),
  )

  return router
}
