/**
 * Per-account UI settings (FE-20, MySQL table `einstellungen`).
 *
 *   GET  /api/einstellungen?konto=<email>  -> { einstellungen: {...} | null }
 *   PUT  /api/einstellungen?konto=<email>  -> { einstellungen: {...} }
 *        Body: { "einstellungen": { ... } } (the bare object is accepted too)
 *
 * Which account? A valid login token wins (`req.benutzer.id`). The prototype
 * has no login UI yet, so without a token the `konto` query parameter (email of
 * the currently displayed account) identifies the account. BE-06 will make the
 * token mandatory; until then this behaves like the other prototype routes.
 * Without a reachable MySQL all routes respond with 503 `db_unavailable`.
 * Details: docs/einstellungen-api.md
 */
import { Router } from 'express'
import { validationError, wrap as wrapFuer } from '../http/fehler.js'
import * as benutzerRepo from '../benutzer/repository.js'
import * as repo from '../einstellungen/repository.js'
import { EinstellungenSchema, KontoSchema } from '../einstellungen/schema.js'

// BE-18: shared error handling (src/http/fehler.js)
const wrap = wrapFuer('einstellungen')

/**
 * Id of the account whose settings are being read/written.
 * `undefined` means the response was already sent (invalid/missing `konto`),
 * `null` means the account does not exist.
 */
async function kontoId(req, res) {
  if (req.benutzer?.id) return (await benutzerRepo.findById(req.benutzer.id))?.id ?? null

  const parsed = KontoSchema.safeParse(req.query.konto)
  if (!parsed.success) {
    validationError(res, parsed.error, 'Für die Einstellungen wird ein Konto (E-Mail-Adresse) benötigt:')
    return undefined
  }
  return (await benutzerRepo.findByEmail(parsed.data))?.id ?? null
}

const kontoNichtGefunden = (res) => res.status(404).json({ error: 'not_found', message: 'Das Konto für die Einstellungen existiert nicht' })

export function createEinstellungenRouter() {
  const router = Router()

  router.get(
    '/',
    wrap(async (req, res) => {
      const id = await kontoId(req, res)
      if (id === undefined) return
      if (!id) return kontoNichtGefunden(res)
      res.json({ einstellungen: await repo.get(id) })
    }),
  )

  router.put(
    '/',
    wrap(async (req, res) => {
      const id = await kontoId(req, res)
      if (id === undefined) return
      if (!id) return kontoNichtGefunden(res)

      const parsed = EinstellungenSchema.safeParse(req.body?.einstellungen ?? req.body ?? {})
      if (!parsed.success) return validationError(res, parsed.error, 'Die Einstellungen sind ungültig:')

      res.json({ einstellungen: await repo.upsert(id, parsed.data) })
    }),
  )

  return router
}
