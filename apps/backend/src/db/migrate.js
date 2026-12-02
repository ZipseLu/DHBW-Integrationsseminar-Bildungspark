/**
 * Minimaler Migrations-Runner.
 *
 * Begriff: Eine "Migration" ist eine nummerierte SQL-Datei, die das
 * Datenbankschema von einem Stand zum nächsten bringt. Jede Datei läuft genau
 * einmal; welche schon gelaufen sind, steht in der Tabelle `schema_migrations`.
 *
 *   apps/backend/db/migrations/001_arbeitsblaetter.sql
 *   apps/backend/db/migrations/002_...sql   (nächste Änderung – nie 001 ändern!)
 *
 * Aufruf: `npm run db:migrate` (scripts/migrate.js) oder automatisch beim
 * Backend-Start (src/index.js), sobald die Datenbank erreichbar ist.
 *
 * Bewusst ohne Framework (Knex, Prisma): ~80 Zeilen, keine Abhängigkeit,
 * jeder im Team kann es lesen. Rollbacks gibt es nicht – im Zweifel eine
 * neue Migration schreiben, die den Fehler korrigiert.
 */
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { withConnection } from '../db.js'

export const MIGRATIONS_DIR = fileURLToPath(new URL('../../db/migrations/', import.meta.url))

const LOCK_NAME = 'bildungspark_migrate'
const LOCK_TIMEOUT_S = 30

/**
 * Zerlegt eine SQL-Datei in einzelne Anweisungen.
 * mysql2 führt mit `query()` standardmäßig nur EINE Anweisung aus – das ist
 * sicherer als `multipleStatements` und reicht für unsere DDL-Dateien.
 * Kommentarzeilen (`-- …`) werden entfernt; Semikolons innerhalb von
 * Zeichenketten kommen in unseren Migrationen nicht vor.
 */
export function splitStatements(sql) {
  const ohneKommentare = sql
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')
  return ohneKommentare
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean)
}

/** Alle Migrationsdateien, sortiert nach Dateiname (001_, 002_, …). */
export async function listMigrationFiles(dir = MIGRATIONS_DIR) {
  const entries = await readdir(dir)
  return entries.filter((name) => /^\d{3}_.+\.sql$/.test(name)).sort()
}

/**
 * BE-20: MySQL errors meaning "this object exists already". ALTER TABLE … ADD COLUMN / ADD INDEX
 * has no IF NOT EXISTS in MySQL, so a step that ran before (e.g. the column was created by hand,
 * or the run stopped before the migration was recorded) fails with one of these on the next run.
 * The schema already has what the statement wants, so the step counts as done.
 */
export const BEREITS_VORHANDEN = new Map([
  ['ER_TABLE_EXISTS_ERROR', 1050],
  ['ER_DUP_FIELDNAME', 1060],
  ['ER_DUP_KEYNAME', 1061],
  ['ER_FK_DUP_NAME', 1826],
])

export function istBereitsVorhanden(error) {
  return BEREITS_VORHANDEN.has(error?.code) || [...BEREITS_VORHANDEN.values()].includes(error?.errno)
}

/**
 * Führt alle noch nicht angewendeten Migrationen aus.
 * @returns {Promise<{ applied: string[], skipped: string[], uebersprungeneSchritte: string[] }>}
 */
export async function runMigrations({ dir = MIGRATIONS_DIR, log = () => {} } = {}) {
  return withConnection((connection) => applyMigrations(connection, { dir, log }))
}

/**
 * The runner itself on an open connection – separated from runMigrations so that the
 * unit test can pass a fake connection without a database.
 */
export async function applyMigrations(connection, { dir = MIGRATIONS_DIR, log = () => {} } = {}) {
  const files = await listMigrationFiles(dir)

  await connection.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name       VARCHAR(120) NOT NULL,
       applied_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
       PRIMARY KEY (name)
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  )

  // Sperre, damit Backend-Start und Testlauf nicht gleichzeitig migrieren
  const [[lock]] = await connection.query('SELECT GET_LOCK(?, ?) AS ok', [LOCK_NAME, LOCK_TIMEOUT_S])
  if (lock.ok !== 1) throw new Error('Migrationssperre nicht erhalten – läuft gerade eine andere Migration?')

  try {
    const [rows] = await connection.query('SELECT name FROM schema_migrations')
    const done = new Set(rows.map((row) => row.name))
    const applied = []
    const skipped = []
    const uebersprungeneSchritte = []

    for (const name of files) {
      if (done.has(name)) {
        skipped.push(name)
        continue
      }
      const sql = await readFile(join(dir, name), 'utf8')
      log(`[migrate] wende an: ${name}`)
      // DDL in MySQL ends transactions implicitly – so no transaction, statement by statement.
      // CREATE/DROP TABLE use IF (NOT) EXISTS. ALTER TABLE … ADD COLUMN/INDEX cannot (MySQL has
      // no IF NOT EXISTS there): if the object exists already, the step is logged and counted as
      // done (BE-20), so one half-applied migration does not block all later ones.
      for (const statement of splitStatements(sql)) {
        try {
          await connection.query(statement)
        } catch (error) {
          if (istBereitsVorhanden(error)) {
            const schritt = `${name}: ${statement.slice(0, 80)}`
            log(`[migrate] übersprungen, existiert schon (${error.code ?? error.errno}): ${schritt}`)
            uebersprungeneSchritte.push(schritt)
            continue
          }
          const wrapped = new Error(`Migration ${name} fehlgeschlagen bei "${statement.slice(0, 80)}": ${error.message}`, { cause: error })
          wrapped.code = error.code
          throw wrapped
        }
      }
      await connection.query('INSERT INTO schema_migrations (name) VALUES (?)', [name])
      applied.push(name)
    }

    return { applied, skipped, uebersprungeneSchritte }
  } finally {
    try {
      await connection.query('SELECT RELEASE_LOCK(?)', [LOCK_NAME])
    } catch {
      // Verbindung schon weg: GET_LOCK ist an die Sitzung gebunden und damit ohnehin frei.
      // Der eigentliche Migrationsfehler soll nicht von diesem zweiten Fehler verdeckt werden.
    }
  }
}
