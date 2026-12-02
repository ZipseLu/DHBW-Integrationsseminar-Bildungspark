import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

/**
 * QS-03: the Playwright version in package.json, package-lock.json and the Docker image
 * must be the same. Otherwise the client in the container looks for a browser build
 * that the image does not contain, and every test fails with "Executable doesn't exist".
 * No browser needed – this test only reads the three files.
 */

const datei = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')

test('Playwright-Version ist in package.json, Lockfile und Dockerfile gleich', () => {
  const paket = JSON.parse(datei('package.json')).devDependencies['@playwright/test']
  expect(paket, '@playwright/test in package.json bitte als feste Version (ohne ^ oder ~) angeben').toMatch(/^\d+\.\d+\.\d+$/)

  const lock = JSON.parse(datei('package-lock.json')).packages['node_modules/@playwright/test'].version
  const image = datei('Dockerfile').match(/mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)/)?.[1]

  expect(lock, 'package-lock.json passt nicht zu package.json – npm install im Ordner e2e ausführen').toBe(paket)
  expect(image, 'Image-Version im e2e/Dockerfile anpassen').toBe(paket)
})
