import { test, expect } from '@playwright/test'
import { anmelden, authHeader } from './anmeldung.js'

/**
 * FE-07 / QS-03: the main process end to end
 *
 *   log in -> KI-Erstellung -> generate one variant -> save -> find it on "Arbeitsblätter"
 *   -> assign it to a participant -> mark it as done -> progress on the dashboard
 *
 * Runs against the real stack (frontend, backend, MySQL). In CI there is no
 * Gemini key, so the backend answers in mock mode; with a key the same test
 * uses the real model (hence the longer timeout).
 * The test creates its own participant and deletes both the participant and the
 * worksheet at the end, so the database stays clean and other data does not interfere.
 */

const apiURL = process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:3000'
const LAGER = 'Lagerlogistik, Handel & Versand'

/** Escapes a title for use in a RegExp (titles contain brackets and dots) */
const genau = (text) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))

test.describe('Hauptprozess: Arbeitsblatt erstellen, speichern, finden und zuordnen', () => {
  test.setTimeout(180_000)

  let gespeicherteId = null
  let kennung = null

  test.beforeEach(async ({ request }) => {
    // Own participant with an active Lager station at level A / standard text – the
    // defaults of the KI-Erstellung, so the new sheet is a direct match.
    // "A00-…" sorts before the sample data (IW3-…), so it is among the rows the dashboard shows.
    kennung = `A00-${String(Date.now()).slice(-6)}`
    const antwort = await request.post(`${apiURL}/api/teilnehmende`, {
      headers: await authHeader(request, apiURL),
      data: { kennung, stufe: 'A', stationen: [{ berufsfeld: LAGER, stufe: 'A', format: 'text', status: 'aktiv' }] },
    })
    expect(antwort.status(), await antwort.text()).toBe(201)
  })

  test.afterEach(async ({ request }) => {
    const headers = await authHeader(request, apiURL)
    if (kennung) {
      await request.delete(`${apiURL}/api/teilnehmende/${kennung}`, { headers })
      kennung = null
    }
    if (gespeicherteId) {
      await request.delete(`${apiURL}/api/arbeitsblaetter/${gespeicherteId}?endgueltig=true`, { headers })
      gespeicherteId = null
    }
  })

  test('KI-Variante erstellen, speichern, in „Arbeitsblätter“ finden und einer Person zuordnen', async ({ page }) => {
    await anmelden(page)
    const nav = page.getByRole('navigation', { name: 'Hauptnavigation' })

    // 1) Create one variant (default: Lagerlogistik, first learning goal, level A, standard text)
    await nav.getByRole('button', { name: /KI-Erstellung/ }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('KI-Erstellung')
    await page.getByPlaceholder('z.B. Sicherheitsregeln beim Gabelstapler').fill('E2E-Test Hauptprozess')
    await page.getByRole('button', { name: /Variante generieren/ }).click()

    const ergebnis = page.getByRole('region', { name: 'Erstellte Varianten' })
    await expect(ergebnis.getByText('1 Variante erstellt')).toBeVisible({ timeout: 90_000 })

    // 2) Save it and remember what the backend stored
    const gespeichert = page.waitForResponse((r) => r.url().endsWith('/api/arbeitsblaetter') && r.request().method() === 'POST')
    await ergebnis.getByRole('button', { name: 'Speichern' }).click()
    const antwort = await gespeichert
    expect(antwort.status()).toBe(201)
    const { arbeitsblatt } = await antwort.json()
    gespeicherteId = arbeitsblatt.id
    await expect(ergebnis.getByRole('button', { name: 'Gespeichert' })).toBeDisabled()
    expect(arbeitsblatt).toMatchObject({ status: 'entwurf', version: 1, kiGeneriert: true, berufsfeld: LAGER, stufe: 'A', format: 'text' })

    // 3) Find it in the list, loaded from the backend
    const liste = page.waitForResponse((r) => r.url().includes('/api/arbeitsblaetter?') && r.request().method() === 'GET')
    await nav.getByRole('button', { name: /Arbeitsblätter/ }).click()
    expect((await liste).ok()).toBeTruthy()

    await page.getByRole('searchbox', { name: 'Arbeitsblätter durchsuchen' }).fill(arbeitsblatt.titel)
    const karte = page.getByRole('article', { name: arbeitsblatt.titel }).first()
    await expect(karte).toBeVisible()
    await expect(karte.getByText('Entwurf')).toBeVisible()
    await expect(karte.getByText('KI', { exact: true })).toBeVisible()
    await expect(page.getByText('es werden Beispieldaten angezeigt', { exact: false })).toHaveCount(0)

    // 4) The history shows the creation with the author
    await karte.getByRole('button', { name: /Weitere Aktionen/ }).click()
    await page.getByRole('menuitem', { name: '🕓 Verlauf' }).click()
    const panel = page.getByRole('dialog')
    await expect(panel.getByText('1 Versionen · Neueste zuerst')).toBeVisible()
    await expect(panel.getByText('erstellt', { exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)

    // 5) Assign it to the participant
    await nav.getByRole('button', { name: /Teilnehmende/ }).click()
    const person = page.getByRole('article', { name: `Teilnehmer ${kennung}` })
    await expect(person).toBeVisible()
    await expect(person.getByText(/Noch keine Arbeitsblätter zugeordnet/)).toBeVisible()
    await person.getByRole('button', { name: 'Details' }).click()
    await person.getByRole('button', { name: /Arbeitsblatt zuweisen/ }).first().click()

    const dialog = page.getByRole('dialog', { name: /Arbeitsblatt zuweisen/ })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('option', { name: genau(arbeitsblatt.titel) }).first().click()
    const zugeordnet = page.waitForResponse((r) => r.url().includes(`/api/teilnehmende/${kennung}/zuordnungen`) && r.request().method() === 'POST')
    await dialog.getByRole('button', { name: 'Zuweisen' }).click()
    expect((await zugeordnet).status()).toBe(201)
    await expect(dialog).toHaveCount(0)

    // The sheet is open and next in line
    await expect(person.getByText(arbeitsblatt.titel).first()).toBeVisible()
    await expect(person.getByText(/als Nächstes/).first()).toBeVisible()

    // 6) Mark it as done
    const erledigt = page.waitForResponse((r) => r.url().includes(`/api/teilnehmende/${kennung}/zuordnungen/`) && r.request().method() === 'PATCH')
    await person.getByRole('button', { name: `${arbeitsblatt.titel} als erledigt markieren` }).click()
    expect((await erledigt).ok()).toBeTruthy()
    await expect(person.getByRole('button', { name: `${arbeitsblatt.titel} wieder öffnen` })).toBeVisible()

    // 7) The dashboard shows the same progress
    await nav.getByRole('button', { name: /Übersicht/ }).click()
    const zeile = page.getByRole('listitem', { name: `Lernstand ${kennung}` })
    await expect(zeile).toContainText('1 von 1 erledigt · 100 %')
  })
})
