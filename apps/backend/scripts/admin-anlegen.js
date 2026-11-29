/**
 * OPS-10: creates the first admin account on a new server – without the example
 * data of `npm run db:seed` (example participants, worksheets and accounts).
 *
 *   ADMIN_PASSWORT='…' npm run admin:anlegen -- --name="Vorname Nachname" --email=name@bildungspark.de
 *
 * In Docker (production):
 *   docker compose -f docker-compose.yml -f docker-compose.prod.yml exec \
 *     -e ADMIN_PASSWORT='…' backend node scripts/admin-anlegen.js --name="…" --email=…
 *
 * The password comes from the environment, not from the command line arguments, so it
 * does not end up in the process list. Further accounts are created in the app
 * (Benutzerverwaltung).
 */
import { CreateSchema } from '../src/benutzer/schema.js'
import * as benutzer from '../src/benutzer/repository.js'
import { closePool } from '../src/db.js'
import { runMigrations } from '../src/db/migrate.js'

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)

async function main() {
  const eingabe = CreateSchema.safeParse({ name: arg('name'), email: arg('email'), rolle: 'admin', passwort: process.env.ADMIN_PASSWORT })
  if (!eingabe.success) {
    console.error('[admin] Bitte --name="…", --email=… und die Umgebungsvariable ADMIN_PASSWORT angeben:')
    for (const issue of eingabe.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`)
    process.exitCode = 1
    return
  }
  await runMigrations({ log: () => {} })
  if (await benutzer.findByEmail(eingabe.data.email)) {
    console.error(`[admin] Es gibt schon ein Konto mit ${eingabe.data.email}.`)
    process.exitCode = 1
    return
  }
  const konto = await benutzer.create(eingabe.data)
  console.log(`[admin] Admin-Konto angelegt: ${konto.name} <${konto.email}>`)
}

main()
  .catch((error) => {
    console.error(`[admin] Fehler: ${error.message}`)
    process.exitCode = 1
  })
  .finally(() => closePool())
