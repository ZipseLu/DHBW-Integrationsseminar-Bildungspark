/**
 * Per-account UI settings (FE-20, MySQL table `einstellungen`).
 *
 *   GET  /api/einstellungen  -> { einstellungen: {...} | null }
 *   PUT  /api/einstellungen  -> { einstellungen: {...} }
 *        Body: { "einstellungen": { ... } } (the bare object is accepted too)
 *
 * Which account? Always the logged-in one (`req.benutzer.id`, BE-06: the login is
 * mandatory). A `konto` query parameter of older clients is ignored, so nobody can
 * read or change the settings of another account.
 * Without a reachable MySQL all routes respond with 503 `db_unavailable`.
 * Details: docs/einstellungen-api.md
 */
import { Router } from 'express'
import { validationError, wrap as wrapFuer } from '../http/fehler.js'
import * as benutzerRepo from '../benutzer/repository.js'
import * as repo from '../einstellungen/repository.js'
import { EinstellungenSchema } from '../einstellungen/schema.js'

// BE-18: shared error handling (src/http/fehler.js)
const wrap = wrapFuer('einstellungen')

/** Id of the logged-in account; `null` if it was deleted after the login */
async function kontoId(req) {
  return (await benutzerRepo.findById(req.benutzer.id))?.id ?? null
}

const kontoNichtGefunden = (res) => res.status(404).json({ error: 'not_found', message: 'Das Konto für die Einstellungen existiert nicht' })

export function createEinstellungenRouter() {
  const router = Router()

  router.get(
    '/',
    wrap(async (req, res) => {
      const id = await kontoId(req)
      if (!id) return kontoNichtGefunden(res)
      res.json({ einstellungen: await repo.get(id) })
    }),
  )

  router.put(
    '/',
    wrap(async (req, res) => {
      const id = await kontoId(req)
      if (!id) return kontoNichtGefunden(res)

      const parsed = EinstellungenSchema.safeParse(req.body?.einstellungen ?? req.body ?? {})
      if (!parsed.success) return validationError(res, parsed.error, 'Die Einstellungen sind ungültig:')

      res.json({ einstellungen: await repo.upsert(id, parsed.data) })
    }),
  )

  return router
}
