import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MIGRATIONS_DIR, applyMigrations, istBereitsVorhanden, listMigrationFiles, splitStatements } from '../../src/db/migrate.js'

describe('splitStatements', () => {
  it('trennt an Semikolons und entfernt Kommentarzeilen', () => {
    const sql = `-- Kommentar; mit Semikolon\nCREATE TABLE a (id INT);\n\n  -- noch einer\nINSERT INTO a VALUES (1);\n`
    expect(splitStatements(sql)).toEqual(['CREATE TABLE a (id INT)', 'INSERT INTO a VALUES (1)'])
  })

  it('liefert fuer leere Dateien keine Anweisungen', () => {
    expect(splitStatements('-- nur Kommentar\n\n')).toEqual([])
  })
})

describe('Migrationsdateien', () => {
  it('sind fortlaufend nummeriert (001_, 002_, …)', async () => {
    const files = await listMigrationFiles(MIGRATIONS_DIR)
    expect(files.length).toBeGreaterThan(0)
    files.forEach((name, index) => expect(name.startsWith(String(index + 1).padStart(3, '0') + '_')).toBe(true))
  })

  it('001 entfernt die nie befuellten Beispieltabellen vom 16.10.', async () => {
    const statements = splitStatements(await readFile(join(MIGRATIONS_DIR, '001_arbeitsblaetter.sql'), 'utf8'))
    for (const tabelle of ['level_contents', 'history_entries', 'stored_documents', 'worksheets']) {
      expect(statements).toContain(`DROP TABLE IF EXISTS \`${tabelle}\``)
    }
    expect(statements.some((s) => /CREATE TABLE IF NOT EXISTS `users`/.test(s))).toBe(true)
  })

  it('006 ergänzt die Spalte geaendert_von an den Arbeitsblättern', async () => {
    const statements = splitStatements(await readFile(join(MIGRATIONS_DIR, '006_geaendert_von.sql'), 'utf8'))
    expect(statements).toEqual(['ALTER TABLE `arbeitsblaetter` ADD COLUMN `geaendert_von` VARCHAR(120) NULL AFTER `erstellt_von`'])
  })

  it('bestehen nur aus wiederholbaren Anweisungen (IF NOT EXISTS / IF EXISTS)', async () => {
    for (const name of await listMigrationFiles(MIGRATIONS_DIR)) {
      const statements = splitStatements(await readFile(join(MIGRATIONS_DIR, name), 'utf8'))
      for (const statement of statements) {
        if (/^CREATE TABLE/i.test(statement)) expect(statement).toMatch(/CREATE TABLE IF NOT EXISTS/i)
        if (/^DROP TABLE/i.test(statement)) expect(statement).toMatch(/DROP TABLE IF EXISTS/i)
      }
    }
  })
})

/** MySQL error as mysql2 reports it */
function mysqlFehler(code, errno, message) {
  return Object.assign(new Error(message), { code, errno })
}

/**
 * Fake connection: remembers every statement and throws the error given for a statement
 * that starts with one of the keys of `fehler`.
 */
function fakeVerbindung({ erledigt = [], fehler = {} } = {}) {
  const ausgefuehrt = []
  const eingetragen = []
  return {
    ausgefuehrt,
    eingetragen,
    async query(sql, params) {
      if (sql.startsWith('SELECT GET_LOCK')) return [[{ ok: 1 }]]
      if (sql.startsWith('SELECT name FROM schema_migrations')) return [erledigt.map((name) => ({ name }))]
      if (sql.startsWith('INSERT INTO schema_migrations')) {
        eingetragen.push(params[0])
        return [{}]
      }
      if (sql.startsWith('CREATE TABLE IF NOT EXISTS schema_migrations') || sql.startsWith('SELECT RELEASE_LOCK')) return [{}]
      ausgefuehrt.push(sql)
      const treffer = Object.keys(fehler).find((anfang) => sql.startsWith(anfang))
      if (treffer) throw fehler[treffer]
      return [{}]
    },
  }
}

describe('applyMigrations (BE-20)', () => {
  let dir

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'bp-migrate-'))
    await writeFile(join(dir, '001_basis.sql'), 'CREATE TABLE IF NOT EXISTS a (id INT);\n')
    await writeFile(join(dir, '002_spalte.sql'), 'ALTER TABLE a ADD COLUMN b INT;\nALTER TABLE a ADD INDEX idx_b (b);\n')
    await writeFile(join(dir, '003_danach.sql'), 'CREATE TABLE IF NOT EXISTS c (id INT);\n')
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('wertet eine schon vorhandene Spalte als erledigt, trägt die Migration ein und macht weiter', async () => {
    const verbindung = fakeVerbindung({
      erledigt: ['001_basis.sql'],
      fehler: { 'ALTER TABLE a ADD COLUMN': mysqlFehler('ER_DUP_FIELDNAME', 1060, "Duplicate column name 'b'") },
    })
    const meldungen = []

    const ergebnis = await applyMigrations(verbindung, { dir, log: (text) => meldungen.push(text) })

    expect(ergebnis.applied).toEqual(['002_spalte.sql', '003_danach.sql'])
    expect(ergebnis.skipped).toEqual(['001_basis.sql'])
    expect(ergebnis.uebersprungeneSchritte).toEqual(['002_spalte.sql: ALTER TABLE a ADD COLUMN b INT'])
    // The index in the same file still runs, and the later migration as well
    expect(verbindung.ausgefuehrt).toEqual(['ALTER TABLE a ADD COLUMN b INT', 'ALTER TABLE a ADD INDEX idx_b (b)', 'CREATE TABLE IF NOT EXISTS c (id INT)'])
    expect(verbindung.eingetragen).toEqual(['002_spalte.sql', '003_danach.sql'])
    expect(meldungen.some((m) => m.includes('übersprungen, existiert schon (ER_DUP_FIELDNAME)') && m.includes('002_spalte.sql'))).toBe(true)
  })

  it('bricht bei anderen Fehlern weiter ab und trägt nichts ein', async () => {
    const verbindung = fakeVerbindung({
      erledigt: ['001_basis.sql'],
      fehler: { 'ALTER TABLE a ADD COLUMN': mysqlFehler('ER_NO_SUCH_TABLE', 1146, "Table 'a' doesn't exist") },
    })

    await expect(applyMigrations(verbindung, { dir })).rejects.toMatchObject({
      code: 'ER_NO_SUCH_TABLE',
      message: expect.stringContaining('Migration 002_spalte.sql fehlgeschlagen'),
    })
    expect(verbindung.eingetragen).toEqual([])
    expect(verbindung.ausgefuehrt).not.toContain('CREATE TABLE IF NOT EXISTS c (id INT)')
  })

  it('erkennt „existiert schon“ am Code und an der Fehlernummer', () => {
    expect(istBereitsVorhanden(mysqlFehler('ER_DUP_KEYNAME', 1061, 'Duplicate key name'))).toBe(true)
    expect(istBereitsVorhanden(mysqlFehler('ER_TABLE_EXISTS_ERROR', 1050, 'exists'))).toBe(true)
    expect(istBereitsVorhanden({ errno: 1826 })).toBe(true)
    expect(istBereitsVorhanden(mysqlFehler('ER_PARSE_ERROR', 1064, 'syntax'))).toBe(false)
    expect(istBereitsVorhanden(undefined)).toBe(false)
  })
})
