/**
 * BE-06: sets a new password for an existing account – e.g. when the sample
 * accounts of an older `npm run db:seed` have a random password that nobody knows.
 * Since BE-06 the app cannot be used without a login.
 *
 *   NEUES_PASSWORT='…' npm run passwort:setzen -- --email=c.hager@bildungspark.example
 *
 * In Docker (development):
 *   docker compose exec -e NEUES_PASSWORT='…' backend npm run passwort:setzen -- --email=…
 *
 * The password comes from the environment, not from the command line arguments, so it
 * does not end up in the process list or the shell history of the container.
 */
import { MIN_PASSWORT } from '../src/benutzer/schema.js'
import * as benutzer from '../src/benutzer/repository.js'
import { closePool } from '../src/db.js'

const email = process.argv.find((a) => a.startsWith('--email='))?.slice('--email='.length).trim().toLowerCase()
const passwort = process.env.NEUES_PASSWORT ?? ''

async function main() {
  if (!email || passwort.length < MIN_PASSWORT) {
    console.error(`[passwort] Bitte --email=… angeben und das neue Passwort (mindestens ${MIN_PASSWORT} Zeichen) in NEUES_PASSWORT setzen.`)
    process.exitCode = 1
    return
  }
  const konto = await benutzer.findByEmail(email)
  if (!konto) {
    console.error(`[passwort] Es gibt kein Konto mit ${email}.`)
    process.exitCode = 1
    return
  }
  await benutzer.update(konto.id, { passwort })
  console.log(`[passwort] Neues Passwort für ${konto.name} <${konto.email}> gesetzt.`)
}

main()
  .catch((error) => {
    console.error(`[passwort] Fehler: ${error.message}`)
    process.exitCode = 1
  })
  .finally(() => closePool())
