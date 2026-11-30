/**
 * Who made a change (BE-05): the person in the history of a worksheet.
 *
 * With a valid login (req.benutzer, set by src/auth/anmeldung.js) the name comes
 * from the token – an `autor` or `erstelltVon` sent in the body is always ignored,
 * even if the token has no `name` claim (pruefeToken allows null). Then the author
 * is `null`, never a name supplied by the client, so nobody can write a change in
 * someone else's name.
 *
 * Without a token the name from the body would be used, like before BE-01. Since
 * BE-06 every API request needs a login (app.js), so in the API the name always
 * comes from the token.
 *
 * @param {import('express').Request} req
 * @param {string | undefined} ausBody name sent by the client (only used without a login)
 * @returns {string | null | undefined}
 */
export function bearbeiter(req, ausBody) {
  return req.benutzer ? (req.benutzer.name ?? null) : ausBody
}
