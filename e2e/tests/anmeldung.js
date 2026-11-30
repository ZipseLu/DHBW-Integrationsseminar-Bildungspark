import { expect } from '@playwright/test'

/**
 * BE-06/FE-08: the app and the API need a login. In CI the sample accounts come from
 * `npm run db:seed` with SEED_PASSWORT=bildungspark-demo (.github/workflows/ci.yml);
 * locally E2E_EMAIL / E2E_PASSWORT can point to another account.
 */
export const E2E_KONTO = {
  email: process.env.E2E_EMAIL ?? 'c.hager@bildungspark.example',
  passwort: process.env.E2E_PASSWORT ?? 'bildungspark-demo',
}

/** Opens the app and logs in through the login form */
export async function anmelden(page) {
  await page.goto('/')
  await page.getByLabel('E-Mail-Adresse').fill(E2E_KONTO.email)
  await page.getByLabel('Passwort').fill(E2E_KONTO.passwort)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible()
}

/** Header with a fresh token for direct API calls (e.g. cleaning up after a test) */
export async function authHeader(request, apiURL) {
  const response = await request.post(`${apiURL}/api/auth/login`, { data: { email: E2E_KONTO.email, passwort: E2E_KONTO.passwort } })
  expect(response.ok(), `Login für ${E2E_KONTO.email} fehlgeschlagen (Status ${response.status()}) – Testkonten mit npm run db:seed anlegen`).toBeTruthy()
  return { Authorization: `Bearer ${(await response.json()).token}` }
}
