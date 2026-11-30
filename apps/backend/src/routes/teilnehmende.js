/**
 * Routen der Teilnehmenden-Verwaltung (BE-02, MySQL).
 *
 *   GET    /api/teilnehmende            alle Profile mit Lernweg
 *   POST   /api/teilnehmende            Profil anlegen (409, wenn die Kennung vergeben ist)
 *   GET    /api/teilnehmende/:kennung   ein Profil
 *   PUT    /api/teilnehmende/:kennung   Stufe und kompletten Lernweg ersetzen
 *   DELETE /api/teilnehmende/:kennung   Profil samt Lernweg löschen
 *
 * § 60 SGB IX: nur pseudonyme Kennungen, keine Namen (siehe src/teilnehmende/schema.js).
 * Ohne erreichbare MySQL antworten alle Routen mit 503 `db_unavailable`.
 * Details und Beispiele: docs/persistenz-teilnehmende.md
 */
import { Router } from 'express'
import { validationError, wrap as wrapFuer } from '../http/fehler.js'
import { erfordereRolle } from '../auth/rollen.js'
import * as repo from '../teilnehmende/repository.js'
import { CreateSchema, UpdateSchema, istKennung, normalisiereKennung } from '../teilnehmende/schema.js'

const notFound = (res, kennung) => res.status(404).json({ error: 'not_found', message: `Teilnehmende/r ${kennung} existiert nicht` })

// BE-18: shared error handling (src/http/fehler.js)
const wrap = wrapFuer('teilnehmende', { konflikt: [repo.KennungVergebenError] })

export function createTeilnehmendeRouter() {
  const router = Router()

  router.get(
    '/',
    wrap(async (_req, res) => {
      const eintraege = await repo.list()
      res.json({ eintraege, gesamt: eintraege.length })
    }),
  )

  router.post(
    '/',
    wrap(async (req, res) => {
      const parsed = CreateSchema.safeParse(req.body ?? {})
      if (!parsed.success) return validationError(res, parsed.error, 'Das Profil kann nicht angelegt werden:')
      const teilnehmer = await repo.create(parsed.data)
      res.status(201).location(`/api/teilnehmende/${encodeURIComponent(teilnehmer.kennung)}`).json({ teilnehmer })
    }),
  )

  // Ungültige Kennung in der URL -> 404 statt Datenbankabfrage
  router.param('kennung', (req, res, next, kennung) => {
    if (!istKennung(kennung)) return notFound(res, kennung)
    // Normalisierte Kennung (Großbuchstaben) für die Handler
    res.locals.kennung = normalisiereKennung(kennung)
    next()
  })

  router.get(
    '/:kennung',
    wrap(async (req, res) => {
      const teilnehmer = await repo.findByKennung(res.locals.kennung)
      if (!teilnehmer) return notFound(res, res.locals.kennung)
      res.json({ teilnehmer })
    }),
  )

  router.put(
    '/:kennung',
    wrap(async (req, res) => {
      const parsed = UpdateSchema.safeParse(req.body ?? {})
      if (!parsed.success) return validationError(res, parsed.error, 'Die Änderung ist ungültig:')
      if (parsed.data.kennung && parsed.data.kennung !== res.locals.kennung) {
        return res.status(400).json({ error: 'validation_error', message: 'Die Kennung kann nicht geändert werden – Profil löschen und neu anlegen.' })
      }
      const teilnehmer = await repo.update(res.locals.kennung, parsed.data)
      if (!teilnehmer) return notFound(res, res.locals.kennung)
      res.json({ teilnehmer })
    }),
  )

  // BE-16: deleting a profile (with its learning progress) only for admins and teachers;
  // assistants may create and edit profiles and record progress
  router.delete(
    '/:kennung',
    erfordereRolle('admin', 'dozent'),
    wrap(async (req, res) => {
      if (!(await repo.remove(res.locals.kennung))) return notFound(res, res.locals.kennung)
      res.status(204).end()
    }),
  )

  return router
}
