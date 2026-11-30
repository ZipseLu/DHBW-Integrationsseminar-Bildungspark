/**
 * Routes of the user administration (BE-03, MySQL, table `users`).
 *
 *   GET    /api/benutzer       all accounts (without password hash)
 *   POST   /api/benutzer       create an account (409 if the email is taken)
 *   GET    /api/benutzer/:id   one account
 *   PATCH  /api/benutzer/:id   change name, email, role and/or password
 *   DELETE /api/benutzer/:id   delete an account
 *
 * Rules: the last admin account can be neither deleted nor downgraded (409);
 * your own account cannot be deleted (409, recognised by the login token).
 * Admins only – applies to every request with a login token (BE-01, src/auth/rollen.js);
 * BE-06 makes the token mandatory.
 * Without a reachable MySQL, all routes respond with 503 `db_unavailable`.
 * Details: docs/benutzerverwaltung-api.md
 */
import { Router } from 'express'
import { validationError, wrap as wrapFuer } from '../http/fehler.js'
import { erfordereRolle } from '../auth/rollen.js'
import * as repo from '../benutzer/repository.js'
import { CreateSchema, PatchSchema } from '../benutzer/schema.js'
import { isUuid } from '../arbeitsblaetter/schema.js'

const notFound = (res, id) => res.status(404).json({ error: 'not_found', message: `Konto ${id} existiert nicht` })

// BE-18: shared error handling (src/http/fehler.js)
const wrap = wrapFuer('benutzer', { konflikt: [repo.BenutzerKonfliktError] })

export function createBenutzerRouter() {
  const router = Router()
  router.use(erfordereRolle('admin'))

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
      if (!parsed.success) return validationError(res, parsed.error, 'Das Konto kann nicht angelegt werden:')
      const benutzer = await repo.create(parsed.data)
      res.status(201).location(`/api/benutzer/${benutzer.id}`).json({ benutzer })
    }),
  )

  router.param('id', (req, res, next, id) => (isUuid(id) ? next() : notFound(res, id)))

  router.get(
    '/:id',
    wrap(async (req, res) => {
      const benutzer = await repo.findById(req.params.id)
      if (!benutzer) return notFound(res, req.params.id)
      res.json({ benutzer })
    }),
  )

  router.patch(
    '/:id',
    wrap(async (req, res) => {
      const parsed = PatchSchema.safeParse(req.body ?? {})
      if (!parsed.success) return validationError(res, parsed.error, 'Die Änderung ist ungültig:')
      const benutzer = await repo.update(req.params.id, parsed.data)
      if (!benutzer) return notFound(res, req.params.id)
      res.json({ benutzer })
    }),
  )

  router.delete(
    '/:id',
    wrap(async (req, res) => {
      if (req.benutzer?.id === req.params.id) {
        return res.status(409).json({ error: 'conflict', code: 'eigenes_konto', message: 'Das eigene Konto kann nicht gelöscht werden' })
      }
      if (!(await repo.remove(req.params.id))) return notFound(res, req.params.id)
      res.status(204).end()
    }),
  )

  return router
}
