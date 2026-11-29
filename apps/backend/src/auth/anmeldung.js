/**
 * Login middleware (BE-01).
 *
 *   authentifiziere     runs in front of the API routes (app.js). A valid
 *                       "Authorization: Bearer <token>" sets
 *                         req.benutzer = { id, rolle, name }
 *                       – the contract that erfordereRolle (src/auth/rollen.js) and
 *                       the user administration (BE-03) expect. An invalid or expired
 *                       token is rejected with 401. Requests without a token pass on
 *                       to erfordereAnmeldung.
 *                       Headers with another scheme (e.g. "Basic …" from an nginx
 *                       access protection in front of the API) count as "no token" –
 *                       the browser would otherwise send Basic on every request and
 *                       every API call would end with 401. Only a broken Bearer
 *                       header is rejected.
 *   erfordereAnmeldung  401 without a valid login. Since BE-06 it runs in front of every
 *                       API route except /api/health and /api/auth/login (app.js).
 */
import { pruefeToken, TokenError } from './token.js'

function nichtAngemeldet(res, code, message) {
  // RFC 6750: tells clients which scheme is expected; does not open a browser login popup
  res.set('WWW-Authenticate', 'Bearer')
  return res.status(401).json({ error: 'unauthorized', code, message })
}

export function authentifiziere(req, res, next) {
  const header = req.get('authorization')
  if (!header) return next()

  const [schema, token, ...rest] = header.trim().split(/\s+/)
  // Another scheme (e.g. "Basic …") is treated like no token: a proxy in front of the
  // API may add it. erfordereAnmeldung then answers 401; only a broken Bearer header
  // is rejected here.
  if (!/^bearer$/i.test(schema)) return next()
  if (!token || rest.length > 0) {
    return nichtAngemeldet(res, 'token_ungueltig', 'Erwartet wird der Header „Authorization: Bearer <Token>“')
  }
  try {
    req.benutzer = pruefeToken(token)
  } catch (error) {
    if (error instanceof TokenError) return nichtAngemeldet(res, error.code, error.message)
    return next(error)
  }
  next()
}

export function erfordereAnmeldung(req, res, next) {
  if (!req.benutzer) return nichtAngemeldet(res, 'anmeldung_erforderlich', 'Bitte zuerst anmelden')
  next()
}
