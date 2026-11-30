import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { createApp } from '../../src/app.js'
import { erstelleToken } from '../../src/auth/token.js'

/**
 * BE-16: only admins and teachers may delete a participant profile. The role check
 * runs before the database, so this works without MySQL.
 */
const token = (rolle) => erstelleToken({ id: `test-${rolle}`, rolle, name: null }).token

describe('DELETE /api/teilnehmende/:kennung – Rollen (BE-16)', () => {
  const app = createApp()

  it('verbietet Assistenzen das Löschen', async () => {
    const response = await request(app).delete('/api/teilnehmende/IW3-9001').set('Authorization', `Bearer ${token('assistent')}`)
    expect(response.status).toBe(403)
    expect(response.body.error).toBe('forbidden')
  })

  it('lässt Admins und Dozierende durch (ohne Datenbank dann 503)', async () => {
    for (const rolle of ['admin', 'dozent']) {
      const response = await request(app).delete('/api/teilnehmende/IW3-9001').set('Authorization', `Bearer ${token(rolle)}`)
      expect(response.status, rolle).not.toBe(403)
    }
  })

  it('erlaubt Assistenzen weiterhin, Profile anzulegen und zu ändern', async () => {
    const profil = { kennung: 'IW3-9001', berufsbilder: [] }
    const anlegen = await request(app).post('/api/teilnehmende').set('Authorization', `Bearer ${token('assistent')}`).send(profil)
    expect(anlegen.status).not.toBe(403)
    const aendern = await request(app).put('/api/teilnehmende/IW3-9001').set('Authorization', `Bearer ${token('assistent')}`).send({ berufsbilder: [] })
    expect(aendern.status).not.toBe(403)
  })
})
