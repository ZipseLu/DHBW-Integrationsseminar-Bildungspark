/**
 * Schemas of the login (BE-01) and of changing your own password (FE-45).
 *
 * The login is deliberately loose: no email format and no minimum password length
 * here – a wrong combination simply gets 401. New passwords use the same rule as
 * the user administration (PasswortSchema / MIN_PASSWORT in src/benutzer/schema.js).
 * The email is compared in lower case (findForLogin).
 */
import { z } from 'zod'
import { PasswortSchema } from '../benutzer/schema.js'

/** Body of POST /api/auth/login */
export const LoginSchema = z.strictObject({
  email: z.string().trim().min(1, 'fehlt').max(255),
  passwort: z.string().min(1, 'fehlt').max(200),
})

/** Body of PUT /api/auth/passwort – only for the signed-in account */
export const PasswortAendernSchema = z.strictObject({
  altesPasswort: z.string().min(1, 'fehlt').max(200),
  neuesPasswort: PasswortSchema,
})
