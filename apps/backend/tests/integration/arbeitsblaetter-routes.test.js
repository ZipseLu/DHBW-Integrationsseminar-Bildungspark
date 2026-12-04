import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import { createApp } from '../../src/app.js'
import { closePool, query } from '../../src/db.js'
import { runMigrations } from '../../src/db/migrate.js'
import { seedArbeitsblaetter, waehleLernziele, FALLBACK_LERNZIELE } from '../../src/arbeitsblaetter/seed.js'
import { count } from '../../src/arbeitsblaetter/repository.js'
import { REQUEST_T_TEXT, WORKSHEET_T_TEXT } from '../fixtures/arbeitsblatt.js'
import { api, apiAls, TEST_KONTEN } from '../helpers/auth.js'
import { erstelleToken } from '../../src/auth/token.js'

/**
 * Routen der Arbeitsblatt-Verwaltung gegen eine echte MySQL.
 * Wie db.test.js: nur mit gesetztem DB_HOST (CI-Job backend-integration,
 * `docker compose --profile test run --rm backend-test` oder lokal mit
 * DB_HOST=127.0.0.1 DB_PORT=3307 DB_NAME=bildungspark_test …). Sonst uebersprungen.
 */
const hasDb = Boolean(process.env.DB_HOST)
const UNBEKANNT = '00000000-0000-4000-8000-000000000000'

const META = { provider: 'gemini', model: 'gemini-3.5-flash', mocked: false, promptVersion: '1.0.1', validation: { ok: true, hinweise: [] } }

/** Speichert ein Blatt mit Abweichungen vom Fixture und liefert das API-Objekt */
async function speichern(app, overrides = {}, body = {}) {
  // BE-06: the name in the history comes from the token, not from erstelltVon in the body
  const client = body.erstelltVon ? apiAls(app, body.erstelltVon) : api(app)
  const response = await client.post('/api/arbeitsblaetter').send({ worksheet: { ...WORKSHEET_T_TEXT, baustein: 1, ausbildungsbaustein: 'Wareneingang', ...overrides }, ...body })
  expect(response.status).toBe(201)
  return response.body.arbeitsblatt
}

describe.skipIf(!hasDb)('Arbeitsblatt-Verwaltung (MySQL)', () => {
  const app = createApp()

  beforeAll(async () => {
    // Harte Sperre vor allem Destruktiven: nur gegen eine *_test-Datenbank laufen
    const [{ db }] = await query('SELECT DATABASE() AS db')
    if (!/_test$/i.test(db ?? '')) {
      throw new Error(`Testlauf abgebrochen: "${db}" ist keine Testdatenbank – DB_NAME=bildungspark_test setzen.`)
    }
    await runMigrations()
  })

  beforeEach(async () => {
    await query('DELETE FROM arbeitsblaetter')
  })

  afterAll(async () => {
    await closePool()
  })

  describe('Migrationen', () => {
    it('sind wiederholbar und protokolliert', async () => {
      const { applied, skipped } = await runMigrations()
      expect(applied).toEqual([])
      expect(skipped).toContain('001_arbeitsblaetter.sql')
      const rows = await query('SELECT name FROM schema_migrations ORDER BY name')
      expect(rows.map((r) => r.name)).toContain('001_arbeitsblaetter.sql')
    })

    it('BE-20: läuft weiter, wenn eine Spalte schon da ist, die Migration aber nicht eingetragen wurde', async () => {
      // The situation from 30.11.: geaendert_von exists, 006 is missing in schema_migrations
      await query("DELETE FROM schema_migrations WHERE name = '006_geaendert_von.sql'")
      const { applied, uebersprungeneSchritte } = await runMigrations()
      expect(applied).toEqual(['006_geaendert_von.sql'])
      expect(uebersprungeneSchritte).toEqual([expect.stringMatching(/^006_geaendert_von\.sql: ALTER TABLE `arbeitsblaetter` ADD COLUMN `geaendert_von`/)])
      const rows = await query("SELECT name FROM schema_migrations WHERE name = '006_geaendert_von.sql'")
      expect(rows).toHaveLength(1)
    })
  })

  describe('POST /api/arbeitsblaetter', () => {
    it('speichert ein Arbeitsblatt als Entwurf mit Version 1 und liefert es mit Inhalt zurueck', async () => {
      const response = await apiAls(app, 'S. Oturucu').post('/api/arbeitsblaetter').send({ worksheet: WORKSHEET_T_TEXT, meta: META })

      expect(response.status).toBe(201)
      expect(response.headers.location).toMatch(/^\/api\/arbeitsblaetter\/[0-9a-f-]{36}$/)
      const { arbeitsblatt } = response.body
      expect(arbeitsblatt).toMatchObject({
        titel: 'Der LKW ist da', berufsfeld: WORKSHEET_T_TEXT.berufsfeld, lernziel: 'Güter entladen', stufe: 'T', format: 'text',
        sprache: 'Leichte Sprache', status: 'entwurf', kiGeneriert: true, favorit: false, elternId: null, version: 1, erstelltVon: 'S. Oturucu',
        baustein: null, ausbildungsbaustein: null,
      })
      expect(arbeitsblatt.inhalt).toEqual(WORKSHEET_T_TEXT)
      expect(new Date(arbeitsblatt.erstelltAm).toString()).not.toBe('Invalid Date')
      expect(arbeitsblatt.geaendertAm).toBe(arbeitsblatt.erstelltAm)
    })

    it('uebernimmt das Ergebnis von POST /api/ai/arbeitsblatt unveraendert (Mock-Durchlauf)', async () => {
      const generated = await api(app).post('/api/ai/arbeitsblatt').send({ ...REQUEST_T_TEXT, stufe: 'A', format: 'piktogramm' })
      expect(generated.status).toBe(200)

      const saved = await api(app).post('/api/arbeitsblaetter').send({ worksheet: generated.body.worksheet, meta: generated.body.meta })
      expect(saved.status).toBe(201)
      expect(saved.body.arbeitsblatt).toMatchObject({ stufe: 'A', format: 'piktogramm', baustein: 1, ausbildungsbaustein: 'Wareneingang', kiGeneriert: true })
      expect(saved.body.arbeitsblatt.inhalt).toEqual(generated.body.worksheet)

      const verlauf = await api(app).get(`/api/arbeitsblaetter/${saved.body.arbeitsblatt.id}/verlauf`)
      expect(verlauf.body.eintraege[0].kiMeta).toMatchObject({ mocked: true, model: 'mock' })
    })

    it('ohne meta gilt das Blatt als manuell erstellt', async () => {
      const blatt = await speichern(app)
      expect(blatt.kiGeneriert).toBe(false)
    })

    it('behaelt Umlaute und Piktogramm-Emoji im Inhalt (utf8mb4)', async () => {
      const einleitung = 'Gefahrgut: ä ö ü ß – 🏗️ 📦 „Achtung“'
      const blatt = await speichern(app, { einleitung })
      const response = await api(app).get(`/api/arbeitsblaetter/${blatt.id}`)
      expect(response.body.arbeitsblatt.inhalt.einleitung).toBe(einleitung)
    })

    it('verknuepft Varianten ueber elternId und prueft, dass das Elternblatt existiert', async () => {
      const eltern = await speichern(app, { stufe: 'T' })
      const kind = await speichern(app, { stufe: 'A' }, { elternId: eltern.id })
      expect(kind.elternId).toBe(eltern.id)

      const fehlt = await api(app).post('/api/arbeitsblaetter').send({ worksheet: WORKSHEET_T_TEXT, elternId: UNBEKANNT })
      expect(fehlt.status).toBe(400)
      expect(fehlt.body.message).toContain('elternId')

      const liste = await api(app).get(`/api/arbeitsblaetter?elternId=${eltern.id}`)
      expect(liste.body.eintraege.map((e) => e.id)).toEqual([kind.id])
    })

    it('lehnt ein ungueltiges Arbeitsblatt mit 400 und deutscher Meldung ab', async () => {
      const response = await api(app).post('/api/arbeitsblaetter').send({ worksheet: { ...WORKSHEET_T_TEXT, stufe: 'X' } })
      expect(response.status).toBe(400)
      expect(response.body.error).toBe('validation_error')
      expect(response.body.message).toContain('worksheet.stufe')
    })

    it('lehnt einen Body ohne worksheet ab', async () => {
      const response = await api(app).post('/api/arbeitsblaetter').send({})
      expect(response.status).toBe(400)
    })
  })

  describe('GET /api/arbeitsblaetter', () => {
    it('liefert eine leere erste Seite', async () => {
      const response = await api(app).get('/api/arbeitsblaetter')
      expect(response.status).toBe(200)
      expect(response.body).toEqual({ eintraege: [], seite: 1, proSeite: 15, gesamt: 0, seiten: 1 })
    })

    it('blaettert ab 15 Eintraegen, neueste zuerst, ohne Inhalt', async () => {
      for (let i = 1; i <= 17; i += 1) await speichern(app, { titel: `Blatt ${String(i).padStart(2, '0')}` })

      const seite1 = await api(app).get('/api/arbeitsblaetter')
      expect(seite1.body).toMatchObject({ seite: 1, proSeite: 15, gesamt: 17, seiten: 2 })
      expect(seite1.body.eintraege).toHaveLength(15)
      expect(seite1.body.eintraege[0]).not.toHaveProperty('inhalt')

      const seite2 = await api(app).get('/api/arbeitsblaetter?seite=2')
      expect(seite2.body.eintraege).toHaveLength(2)

      // Neueste zuerst: Zeitstempel fallen ueber beide Seiten monoton, kein Blatt doppelt oder vergessen.
      // (Nicht auf exakte Titel pruefen – zwei Inserts koennen dieselbe Millisekunde haben.)
      const alle = [...seite1.body.eintraege, ...seite2.body.eintraege]
      expect(new Set(alle.map((e) => e.id)).size).toBe(17)
      const zeiten = alle.map((e) => e.geaendertAm)
      expect(zeiten).toEqual([...zeiten].sort().reverse())
      expect(seite2.body.eintraege.map((e) => e.titel)).toContain('Blatt 01')

      const nachTitel = await api(app).get('/api/arbeitsblaetter?sortierung=titel&proSeite=3')
      expect(nachTitel.body.eintraege.map((e) => e.titel)).toEqual(['Blatt 01', 'Blatt 02', 'Blatt 03'])

      const aelteste = (await api(app).get('/api/arbeitsblaetter?sortierung=aelteste&proSeite=50')).body.eintraege.map((e) => e.geaendertAm)
      expect(aelteste).toEqual([...aelteste].sort())
    })

    it('filtert nach Berufsfeld, Baustein, Ausbildungsbaustein, Stufe, Format, Sprache, Favorit und KI', async () => {
      await speichern(app, { stufe: 'T', format: 'text' }, { meta: META })
      await speichern(app, { stufe: 'A', format: 'piktogramm', sprache: 'Standardsprache' }, { favorit: true })
      await speichern(app, { berufsfeld: 'Gastronomie & Hauswirtschaft', baustein: 2, ausbildungsbaustein: 'Küche', stufe: 'F' })

      const get = async (qs) => (await api(app).get(`/api/arbeitsblaetter?${qs}`)).body.eintraege
      expect(await get('berufsfeld=Gastronomie%20%26%20Hauswirtschaft')).toHaveLength(1)
      expect(await get('baustein=2')).toHaveLength(1)
      expect(await get('ausbildungsbaustein=Wareneingang')).toHaveLength(2)
      expect((await get('stufe=T,A')).map((e) => e.stufe).sort()).toEqual(['A', 'T'])
      expect(await get('format=piktogramm')).toHaveLength(1)
      expect(await get('sprache=Standardsprache')).toHaveLength(1)
      expect(await get('favorit=true')).toHaveLength(1)
      expect(await get('kiGeneriert=true')).toHaveLength(1)
      expect(await get('kiGeneriert=false')).toHaveLength(2)
      expect(await get('stufe=B')).toHaveLength(0)
    })

    it('sucht in Titel, Lernziel, Ausbildungsbaustein und Berufsfeld; Platzhalter werden nicht interpretiert', async () => {
      await speichern(app, { titel: 'Der LKW ist da' })
      await speichern(app, { titel: 'Regal einräumen', lernziel: 'Güter lagern' })

      const get = async (q) => (await api(app).get(`/api/arbeitsblaetter?q=${encodeURIComponent(q)}`)).body.eintraege
      expect(await get('lkw')).toHaveLength(1)
      expect(await get('güter')).toHaveLength(2)
      expect(await get('Wareneingang')).toHaveLength(2)
      expect(await get('Lagerlogistik')).toHaveLength(2)
      expect(await get('%')).toHaveLength(0)
      expect(await get('_KW')).toHaveLength(0)
    })

    it('blendet archivierte Blaetter standardmaessig aus; status=alle zeigt sie', async () => {
      const blatt = await speichern(app)
      await api(app).delete(`/api/arbeitsblaetter/${blatt.id}`)
      expect((await api(app).get('/api/arbeitsblaetter')).body.gesamt).toBe(0)
      expect((await api(app).get('/api/arbeitsblaetter?status=alle')).body.gesamt).toBe(1)
      expect((await api(app).get('/api/arbeitsblaetter?status=archiviert')).body.gesamt).toBe(1)
    })

    it('lehnt ungueltige Filter mit 400 ab', async () => {
      const response = await api(app).get('/api/arbeitsblaetter?stufe=X&proSeite=999')
      expect(response.status).toBe(400)
      expect(response.body.error).toBe('validation_error')
    })
  })

  describe('GET /api/arbeitsblaetter/filteroptionen', () => {
    it('liefert Berufsfelder und Bausteine der nicht archivierten Blaetter', async () => {
      await speichern(app)
      await speichern(app, { stufe: 'A' })
      await speichern(app, { berufsfeld: 'Gastronomie & Hauswirtschaft', baustein: 2, ausbildungsbaustein: 'Küche' })
      const archiviert = await speichern(app, { berufsfeld: 'Metalltechnik & Montage', baustein: 2, ausbildungsbaustein: 'Fügen' })
      await api(app).delete(`/api/arbeitsblaetter/${archiviert.id}`)

      const response = await api(app).get('/api/arbeitsblaetter/filteroptionen')
      expect(response.status).toBe(200)
      expect(response.body.berufsfelder).toEqual(['Gastronomie & Hauswirtschaft', 'Lagerlogistik, Handel & Versand'])
      expect(response.body.bausteine).toEqual([
        { berufsfeld: 'Gastronomie & Hauswirtschaft', baustein: 2, ausbildungsbaustein: 'Küche', anzahl: 1 },
        { berufsfeld: 'Lagerlogistik, Handel & Versand', baustein: 1, ausbildungsbaustein: 'Wareneingang', anzahl: 2 },
      ])
    })
  })

  describe('GET /api/arbeitsblaetter/:id', () => {
    it('liefert das Blatt mit Inhalt', async () => {
      const blatt = await speichern(app)
      const response = await api(app).get(`/api/arbeitsblaetter/${blatt.id}`)
      expect(response.status).toBe(200)
      expect(response.body.arbeitsblatt.inhalt.aufgaben).toHaveLength(4)
    })

    it('antwortet fuer unbekannte und ungueltige IDs mit 404', async () => {
      expect((await api(app).get(`/api/arbeitsblaetter/${UNBEKANNT}`)).status).toBe(404)
      const kaputt = await api(app).get('/api/arbeitsblaetter/keine-uuid')
      expect(kaputt.status).toBe(404)
      expect(kaputt.body.error).toBe('not_found')
    })
  })

  describe('PATCH /api/arbeitsblaetter/:id', () => {
    it('Favorit aendern schreibt keine neue Version und laesst das Aenderungsdatum (BE-17)', async () => {
      const blatt = await speichern(app)
      await new Promise((resolve) => setTimeout(resolve, 1100)) // DATETIME has second precision
      const response = await api(app).patch(`/api/arbeitsblaetter/${blatt.id}`).send({ favorit: true })
      expect(response.status).toBe(200)
      expect(response.body.arbeitsblatt).toMatchObject({ favorit: true, version: 1, geaendertAm: blatt.geaendertAm })
    })

    it('neuer Inhalt wird Version 2 mit Aktion "bearbeitet" und aktualisiert die Listenfelder', async () => {
      const blatt = await speichern(app)
      const geaendert = { ...WORKSHEET_T_TEXT, titel: 'Der LKW ist weg', stufe: 'A' }
      const response = await apiAls(app, 'T. Neumann').patch(`/api/arbeitsblaetter/${blatt.id}`).send({ worksheet: geaendert, notiz: 'Titel angepasst' })
      expect(response.status).toBe(200)
      expect(response.body.arbeitsblatt).toMatchObject({ titel: 'Der LKW ist weg', stufe: 'A', version: 2 })
      expect(response.body.arbeitsblatt.inhalt).toEqual(geaendert)

      const verlauf = await api(app).get(`/api/arbeitsblaetter/${blatt.id}/verlauf`)
      expect(verlauf.body.eintraege.map((e) => [e.version, e.aktion, e.autor, e.notiz])).toEqual([
        [2, 'bearbeitet', 'T. Neumann', 'Titel angepasst'],
        [1, 'erstellt', TEST_KONTEN.admin.name, null],
      ])
      expect(verlauf.body.eintraege[0]).not.toHaveProperty('inhalt')

      const alt = await api(app).get(`/api/arbeitsblaetter/${blatt.id}/versionen/1`)
      expect(alt.body.version.inhalt.titel).toBe('Der LKW ist da')
      expect((await api(app).get(`/api/arbeitsblaetter/${blatt.id}/versionen/9`)).status).toBe(404)
      expect((await api(app).get(`/api/arbeitsblaetter/${blatt.id}/versionen/1abc`)).status).toBe(404)

      const mitInhalt = await api(app).get(`/api/arbeitsblaetter/${blatt.id}/verlauf?inhalt=true`)
      expect(mitInhalt.body.eintraege.map((e) => e.inhalt.titel)).toEqual(['Der LKW ist weg', 'Der LKW ist da'])
      expect((await api(app).get(`/api/arbeitsblaetter/${UNBEKANNT}/verlauf`)).status).toBe(404)
    })

    it('KI-Anpassung mit meta macht ein manuelles Blatt zu einem KI-Blatt und protokolliert die Meta', async () => {
      const blatt = await speichern(app)
      expect(blatt.kiGeneriert).toBe(false)
      const response = await api(app).patch(`/api/arbeitsblaetter/${blatt.id}`).send({ worksheet: WORKSHEET_T_TEXT, aktion: 'KI-angepasst', meta: META })
      expect(response.status).toBe(200)
      expect(response.body.arbeitsblatt).toMatchObject({ kiGeneriert: true, version: 2 })
      const verlauf = await api(app).get(`/api/arbeitsblaetter/${blatt.id}/verlauf`)
      expect(verlauf.body.eintraege[0]).toMatchObject({ aktion: 'KI-angepasst', kiMeta: { model: 'gemini-3.5-flash', mocked: false } })
      expect((await api(app).patch(`/api/arbeitsblaetter/${blatt.id}`).send({ favorit: true, meta: META })).status).toBe(400)
    })

    it('zwei gleichzeitige Aenderungen verlieren nichts und lassen das Blatt aenderbar (Zeilensperre)', async () => {
      const blatt = await speichern(app)
      const geaendert = { ...WORKSHEET_T_TEXT, titel: 'Parallel geändert' }
      const [a, b] = await Promise.all([
        api(app).patch(`/api/arbeitsblaetter/${blatt.id}`).send({ worksheet: geaendert }),
        api(app).patch(`/api/arbeitsblaetter/${blatt.id}`).send({ favorit: true }),
      ])
      expect([a.status, b.status]).toEqual([200, 200])

      const danach = (await api(app).get(`/api/arbeitsblaetter/${blatt.id}`)).body.arbeitsblatt
      expect(danach).toMatchObject({ titel: 'Parallel geändert', favorit: true, version: 2 })
      expect(danach.inhalt.titel).toBe('Parallel geändert')

      const weiter = await api(app).patch(`/api/arbeitsblaetter/${blatt.id}`).send({ status: 'freigegeben' })
      expect(weiter.status).toBe(200)
      expect(weiter.body.arbeitsblatt.version).toBe(3)
    })

    it('Freigabe und Archivierung werden als Versionen protokolliert, KI-angepasst ist waehlbar', async () => {
      const blatt = await speichern(app)
      const frei = await apiAls(app, 'C. Hager').patch(`/api/arbeitsblaetter/${blatt.id}`).send({ status: 'freigegeben' })
      expect(frei.body.arbeitsblatt).toMatchObject({ status: 'freigegeben', version: 2 })

      const nochmal = await api(app).patch(`/api/arbeitsblaetter/${blatt.id}`).send({ status: 'freigegeben' })
      expect(nochmal.body.arbeitsblatt.version).toBe(2)

      const ki = await api(app).patch(`/api/arbeitsblaetter/${blatt.id}`).send({ worksheet: WORKSHEET_T_TEXT, aktion: 'KI-angepasst' })
      expect(ki.body.arbeitsblatt.version).toBe(3)

      const zurueck = await api(app).patch(`/api/arbeitsblaetter/${blatt.id}`).send({ status: 'entwurf' })
      expect(zurueck.body.arbeitsblatt).toMatchObject({ status: 'entwurf', version: 4 })

      const verlauf = await api(app).get(`/api/arbeitsblaetter/${blatt.id}/verlauf`)
      expect(verlauf.body.eintraege.map((e) => e.aktion)).toEqual(['bearbeitet', 'KI-angepasst', 'freigegeben', 'erstellt'])
    })

    it('lehnt leere Aenderungen ab und meldet unbekannte Blaetter', async () => {
      const blatt = await speichern(app)
      expect((await api(app).patch(`/api/arbeitsblaetter/${blatt.id}`).send({})).status).toBe(400)
      expect((await api(app).patch(`/api/arbeitsblaetter/${UNBEKANNT}`).send({ favorit: true })).status).toBe(404)
    })
  })

  describe('DELETE /api/arbeitsblaetter/:id', () => {
    it('archiviert standardmaessig (mit Autor und Notiz im Verlauf) und loescht nur mit ?endgueltig=true', async () => {
      const blatt = await speichern(app)
      const archiviert = await apiAls(app, 'T. Neumann').delete(`/api/arbeitsblaetter/${blatt.id}`).send({ notiz: 'veraltet' })
      expect(archiviert.status).toBe(200)
      expect(archiviert.body.arbeitsblatt).toMatchObject({ status: 'archiviert', version: 2 })
      const verlauf = await api(app).get(`/api/arbeitsblaetter/${blatt.id}/verlauf`)
      expect(verlauf.body.eintraege[0]).toMatchObject({ aktion: 'archiviert', autor: 'T. Neumann', notiz: 'veraltet' })

      const weg = await api(app).delete(`/api/arbeitsblaetter/${blatt.id}?endgueltig=true`)
      expect(weg.status).toBe(204)
      expect((await api(app).get(`/api/arbeitsblaetter/${blatt.id}`)).status).toBe(404)
      expect(await query('SELECT COUNT(*) AS n FROM arbeitsblatt_versionen WHERE arbeitsblatt_id = ?', [blatt.id])).toEqual([{ n: 0 }])
      expect((await api(app).delete(`/api/arbeitsblaetter/${blatt.id}?endgueltig=true`)).status).toBe(404)
    })

    it('lehnt eine zu lange Notiz beim Archivieren mit 400 ab', async () => {
      const blatt = await speichern(app)
      const response = await api(app).delete(`/api/arbeitsblaetter/${blatt.id}`).send({ notiz: 'x'.repeat(501) })
      expect(response.status).toBe(400)
      expect(response.body.error).toBe('validation_error')
    })

    it('macht beim endgueltigen Loeschen der Wurzel die aelteste Variante zur neuen Wurzel', async () => {
      const wurzel = await speichern(app, { stufe: 'T' })
      const a = await speichern(app, { stufe: 'A' }, { elternId: wurzel.id })
      const f = await speichern(app, { stufe: 'F' }, { elternId: wurzel.id })

      expect((await api(app).delete(`/api/arbeitsblaetter/${wurzel.id}?endgueltig=true`)).status).toBe(204)

      const neuA = (await api(app).get(`/api/arbeitsblaetter/${a.id}`)).body.arbeitsblatt
      const neuF = (await api(app).get(`/api/arbeitsblaetter/${f.id}`)).body.arbeitsblatt
      expect(neuA.elternId).toBeNull()
      expect(neuF.elternId).toBe(a.id)
    })
  })

  describe('GET /api/arbeitsblaetter/:id/docx', () => {
    it('liefert die aktuelle Version als Word-Datei', async () => {
      const blatt = await speichern(app)
      const response = await api(app).get(`/api/arbeitsblaetter/${blatt.id}/docx`).responseType('blob')
      expect(response.status).toBe(200)
      expect(response.headers['content-type']).toContain('wordprocessingml')
      expect(response.headers['content-disposition']).toContain('_T-text.docx')
      expect(Buffer.from(response.body).subarray(0, 2).toString()).toBe('PK')
    })
  })

  describe('Bearbeiter aus der Anmeldung (BE-05)', () => {
    const blatt = (overrides = {}) => ({ worksheet: { ...WORKSHEET_T_TEXT, baustein: 1, ausbildungsbaustein: 'Wareneingang' }, ...overrides })

    it('übernimmt beim Speichern den Namen aus dem Token, nicht erstelltVon aus dem Body', async () => {
      const response = await api(app, 'dozent').post('/api/arbeitsblaetter').send(blatt({ erstelltVon: 'Jemand Anderes' }))
      expect(response.status).toBe(201)
      expect(response.body.arbeitsblatt.erstelltVon).toBe(TEST_KONTEN.dozent.name)
      expect(response.body.arbeitsblatt.geaendertVon).toBe(TEST_KONTEN.dozent.name)
      expect(JSON.stringify(response.body)).not.toContain('Jemand Anderes')
      const verlauf = await api(app).get(`/api/arbeitsblaetter/${response.body.arbeitsblatt.id}/verlauf`)
      expect(verlauf.body.eintraege[0]).toMatchObject({ aktion: 'erstellt', autor: TEST_KONTEN.dozent.name })
    })

    it('trägt bei Änderung, Freigabe und Archivierung den angemeldeten Bearbeiter in den Verlauf ein', async () => {
      const { id } = await speichern(app)
      const neu = { ...WORKSHEET_T_TEXT, baustein: 1, ausbildungsbaustein: 'Wareneingang', titel: 'Geändert' }

      const bearbeitet = await api(app, 'assistent').patch(`/api/arbeitsblaetter/${id}`).send({ worksheet: neu, autor: 'Gefälscht' })
      expect(bearbeitet.status).toBe(200)
      expect(bearbeitet.body.arbeitsblatt.geaendertVon).toBe(TEST_KONTEN.assistent.name)

      const freigegeben = await api(app, 'dozent').patch(`/api/arbeitsblaetter/${id}`).send({ status: 'freigegeben', autor: 'Gefälscht', notiz: 'passt' })
      expect(freigegeben.status).toBe(200)
      expect(freigegeben.body.arbeitsblatt.geaendertVon).toBe(TEST_KONTEN.dozent.name)

      const archiviert = await api(app, 'admin').delete(`/api/arbeitsblaetter/${id}`).send({ autor: 'Gefälscht' })
      expect(archiviert.status).toBe(200)
      expect(archiviert.body.arbeitsblatt.geaendertVon).toBe(TEST_KONTEN.admin.name)

      const verlauf = await api(app).get(`/api/arbeitsblaetter/${id}/verlauf`)
      expect(verlauf.status).toBe(200)
      // Neueste zuerst: Person, Aktion, Datum je Eintrag
      const eintraege = verlauf.body.eintraege.map(({ aktion, autor }) => ({ aktion, autor }))
      expect(eintraege.slice(0, 3)).toEqual([
        { aktion: 'archiviert', autor: TEST_KONTEN.admin.name },
        { aktion: 'freigegeben', autor: TEST_KONTEN.dozent.name },
        { aktion: 'bearbeitet', autor: TEST_KONTEN.assistent.name },
      ])
      for (const eintrag of verlauf.body.eintraege) expect(Date.parse(eintrag.erstelltAm)).not.toBeNaN()
      expect(JSON.stringify(verlauf.body)).not.toContain('Gefälscht')
    })

    it('lässt geaendertVon bei einer reinen Favoritenänderung unverändert – mit Anmeldung (BE-15)', async () => {
      const angelegt = await api(app, 'dozent').post('/api/arbeitsblaetter').send(blatt())
      expect(angelegt.status).toBe(201)
      const { id } = angelegt.body.arbeitsblatt
      expect(angelegt.body.arbeitsblatt.geaendertVon).toBe(TEST_KONTEN.dozent.name)

      // Die Assistenz setzt den Stern – der Bearbeiter bleibt das Konto, das das Blatt angelegt hat
      const favorit = await api(app, 'assistent').patch(`/api/arbeitsblaetter/${id}`).send({ favorit: true, autor: 'Gefälscht' })
      expect(favorit.status).toBe(200)
      expect(favorit.body.arbeitsblatt.favorit).toBe(true)
      expect(favorit.body.arbeitsblatt.version).toBe(1)
      expect(favorit.body.arbeitsblatt.geaendertVon).toBe(TEST_KONTEN.dozent.name)
      const verlauf = await api(app).get(`/api/arbeitsblaetter/${id}/verlauf`)
      expect(verlauf.body.eintraege).toHaveLength(1)
      expect(verlauf.body.eintraege[0]).toMatchObject({ aktion: 'erstellt', autor: TEST_KONTEN.dozent.name })
      expect(JSON.stringify(verlauf.body)).not.toContain('Gefälscht')
    })

    it('lässt geaendertVon bei einer reinen Favoritenänderung unverändert – auch mit Namen im Body (BE-15)', async () => {
      const { id } = await speichern(app, {}, { erstelltVon: 'C. Hager' })
      expect((await api(app).get(`/api/arbeitsblaetter/${id}`)).body.arbeitsblatt.geaendertVon).toBe('C. Hager')

      // Another person sets the star: the existing name must not change
      const favorit = await api(app).patch(`/api/arbeitsblaetter/${id}`).send({ favorit: true })
      expect(favorit.status).toBe(200)
      expect(favorit.body.arbeitsblatt.favorit).toBe(true)
      expect(favorit.body.arbeitsblatt.geaendertVon).toBe('C. Hager')

      // Auch ein mitgeschickter Name überschreibt den Bearbeiter nicht
      const zurueck = await api(app).patch(`/api/arbeitsblaetter/${id}`).send({ favorit: false, autor: 'Jemand Anderes' })
      expect(zurueck.status).toBe(200)
      expect(zurueck.body.arbeitsblatt.favorit).toBe(false)
      expect(zurueck.body.arbeitsblatt.geaendertVon).toBe('C. Hager')
      expect((await api(app).get(`/api/arbeitsblaetter/${id}/verlauf`)).body.eintraege.map((v) => v.autor)).toEqual(['C. Hager'])
    })

    it('lässt auch bei einem Token ohne name-Claim keinen Body-Namen zu', async () => {
      const token = erstelleToken({ ...TEST_KONTEN.dozent, name: null }).token
      const response = await api(app)
        .post('/api/arbeitsblaetter')
        .set('Authorization', `Bearer ${token}`)
        .send(blatt({ erstelltVon: 'Gefälscht' }))
      expect(response.status).toBe(201)
      expect(response.body.arbeitsblatt.erstelltVon).toBeNull()
      expect(response.body.arbeitsblatt.geaendertVon).toBeNull()
    })

    it('ohne Token ändert niemand etwas (BE-06)', async () => {
      const { id } = await speichern(app, {}, { erstelltVon: 'C. Hager' })
      const ohne = await request(app).patch(`/api/arbeitsblaetter/${id}`).send({ status: 'freigegeben', autor: 'C. Hager' })
      expect(ohne.status).toBe(401)
      expect((await request(app).post('/api/arbeitsblaetter').send(blatt())).status).toBe(401)
      const verlauf = await api(app).get(`/api/arbeitsblaetter/${id}/verlauf`)
      expect(verlauf.body.eintraege.map((v) => v.aktion)).toEqual(['erstellt'])
    })

    it('Freigeben und auf Entwurf zurücksetzen nur für admin und dozent', async () => {
      const { id } = await speichern(app)
      const assistenz = await api(app, 'assistent').patch(`/api/arbeitsblaetter/${id}`).send({ status: 'freigegeben' })
      expect(assistenz.status).toBe(403)
      expect(assistenz.body.error).toBe('forbidden')
      expect((await api(app).get(`/api/arbeitsblaetter/${id}`)).body.arbeitsblatt.status).toBe('entwurf')

      expect((await api(app, 'dozent').patch(`/api/arbeitsblaetter/${id}`).send({ status: 'freigegeben' })).status).toBe(200)
      expect((await api(app, 'assistent').patch(`/api/arbeitsblaetter/${id}`).send({ status: 'entwurf' })).status).toBe(403)
    })

    it('Assistenz darf Inhalt bearbeiten und Favoriten setzen', async () => {
      const { id } = await speichern(app)
      expect((await api(app, 'assistent').patch(`/api/arbeitsblaetter/${id}`).send({ favorit: true })).status).toBe(200)
    })

    it('archivieren nur admin/dozent, endgültig löschen nur admin', async () => {
      const { id } = await speichern(app)
      expect((await api(app, 'assistent').delete(`/api/arbeitsblaetter/${id}`)).status).toBe(403)
      expect((await api(app, 'dozent').delete(`/api/arbeitsblaetter/${id}?endgueltig=true`)).status).toBe(403)
      expect((await api(app, 'dozent').delete(`/api/arbeitsblaetter/${id}`)).status).toBe(200)
      expect((await api(app, 'admin').delete(`/api/arbeitsblaetter/${id}?endgueltig=true`)).status).toBe(204)
    })
  })

  describe('Seed', () => {
    it('legt je Lernziel vier verknuepfte Blaetter an und laeuft nicht doppelt', async () => {
      const erst = await seedArbeitsblaetter({ lernziele: 2 })
      expect(erst).toMatchObject({ angelegt: 8, uebersprungen: false })
      expect(await count()).toBe(8)

      const liste = (await api(app).get('/api/arbeitsblaetter?proSeite=50&status=alle')).body.eintraege
      const eltern = liste.filter((e) => e.elternId === null)
      expect(eltern).toHaveLength(2)
      expect(liste.filter((e) => e.elternId === eltern[0].id || e.elternId === eltern[1].id)).toHaveLength(6)

      const zweit = await seedArbeitsblaetter({ lernziele: 2 })
      expect(zweit.uebersprungen).toBe(true)
      expect(await count()).toBe(8)

      const reset = await seedArbeitsblaetter({ lernziele: 1, reset: true })
      expect(reset.angelegt).toBe(4)
      expect(await count()).toBe(4)
    })
  })
})

describe('waehleLernziele', () => {
  it('verteilt die Auswahl reihum ueber die Berufsfelder', () => {
    // FALLBACK: Lager (BS 1), Gastro, Lager (BS 3), Metall -> erst je Berufsfeld eines, dann das zweite Lager-Lernziel
    expect(waehleLernziele(FALLBACK_LERNZIELE, 3).map((lz) => lz.berufsfeld)).toEqual([
      'Lagerlogistik, Handel & Versand', 'Gastronomie & Hauswirtschaft', 'Metalltechnik & Montage',
    ])
    expect(waehleLernziele(FALLBACK_LERNZIELE, 4).map((lz) => lz.baustein)).toEqual([1, 2, 2, 3])
  })

  it('liefert hoechstens so viele Lernziele, wie es gibt', () => {
    expect(waehleLernziele(FALLBACK_LERNZIELE, 50)).toHaveLength(FALLBACK_LERNZIELE.length)
  })
})

describe.skipIf(hasDb)('Arbeitsblatt-Verwaltung ohne Datenbank', () => {
  const app = createApp()

  it('antwortet mit 503 db_unavailable statt mit einem Absturz', async () => {
    const response = await api(app).get('/api/arbeitsblaetter')
    expect(response.status).toBe(503)
    expect(response.body.error).toBe('db_unavailable')
    expect(response.body.message).toContain('MySQL')
  })

  it('prueft Eingaben auch ohne Datenbank (400 vor 503)', async () => {
    const response = await api(app).post('/api/arbeitsblaetter').send({ worksheet: { titel: 'kaputt' } })
    expect(response.status).toBe(400)
  })
})
