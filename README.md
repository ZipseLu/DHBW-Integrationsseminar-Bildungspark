# dhbw-integrationsseminar.bildungspark

Arbeitsblattverwaltung für den Bildungspark Heilbronn-Franken.

> **Status (15.11.2026):** Prototyp. Docker, CI und Test-Pipeline stehen.
> Das Frontend enthält alle Seiten des Figma-Mockups (Version 41): **Dashboard**, **Lehrpläne**, **Arbeitsblätter**, **KI-Erstellung**,
> **Teilnehmende**, **Benutzerverwaltung** und **Einstellungen**.
> Arbeitsblätter, Lehrpläne, KI-Erstellung, Teilnehmende und Benutzerverwaltung nutzen das Backend;
> ohne Backend zeigen sie Beispieldaten mit Hinweis. Nur die Einstellungen bleiben rein lokal.
> **Neu: Die KI-Erstellung erzeugt echte Arbeitsblätter über das Backend** (Lernziel aus dem Lehrplan →
> Gemini → Validator → Anzeige → Word-Export; ohne API-Key im Mock-Modus) – siehe
> **[docs/prototyp-ki-arbeitsblatt.md](docs/prototyp-ki-arbeitsblatt.md)**.
> Die Seite Arbeitsblätter zeigt die in MySQL gespeicherten Arbeitsblätter (Suche, Filter, Favoriten,
> Vorschau, Bearbeiten, Archivieren), exportiert Word-Dateien und öffnet für gespeicherte Blätter eine
> Druckansicht („Als PDF speichern“). „✦ Anpassen“ übergibt Berufsfeld, Lernziel und Inhalt des
> Arbeitsblatts als Vorlage an die KI-Erstellung – genauso wie ein hochgeladenes Dokument (FE-05).
> Simuliert ist nur noch die Varianten-Generierung aus Websuchtreffern; dort hat
> „Alle zur Bibliothek hinzufügen“ noch keine Funktion.
>
> Die Beispieldaten stammen aus den 14 Lehrplänen des Bildungsparks (TQ Lager, Metall, Gastro).
> Was fachlich belegt ist und was Annahme bleibt, steht in **[docs/fachliche-grundlagen.md](docs/fachliche-grundlagen.md)** –
> insbesondere die Bezeichnungen der Stufen T/A/F/B und die Liste der Berufsfelder sind vom
> Bildungspark noch zu bestätigen.

---

## Quick Run: KI-Arbeitsblatt in 5 Minuten (ohne Docker)

Voraussetzung: Node 22 und npm. Alle Befehle im Ordner des Repos.

1. **Branch holen** (solange der Prototyp noch nicht in `main` ist):

   ```bash
   git fetch && git checkout feature/ki-arbeitsblatt
   ```

2. **Pakete installieren** (einmalig, je App):

   ```bash
   cd apps/backend && npm ci && cd ../frontend && npm ci && cd ../..
   ```

3. **Optional: Gemini-Key eintragen.** Im Repo-Root `.env` aus der Vorlage anlegen (landet nicht in Git) und den Key eintragen:

   ```bash
   cp .env.example .env
   ```

   In der `.env` die Zeile `GEMINI_API_KEY=` ausfüllen. Dieselbe Datei nutzt auch Docker Compose.
   Kostenloser Key: <https://aistudio.google.com/apikey>. Ohne Key läuft alles im Mock-Modus mit einer festen Beispielantwort.

4. **Backend starten** (Terminal 1, bleibt offen):

   ```bash
   cd apps/backend && npm run dev
   ```

5. **Frontend starten** (Terminal 2, bleibt offen):

   ```bash
   cd apps/frontend && npm run dev
   ```

6. **Ausprobieren:** <http://localhost:5173> → **KI-Erstellung** → Lernziel wählen (z. B. *Baustein 1 · Güter entladen*) →
   Stufe **T** → **✦ 1 Variante generieren** → nach 5–20 Sekunden Ergebnis lesen → **📄 .docx** öffnet die Word-Datei.

7. **Beenden:** in beiden Terminals `Ctrl+C`.

Wenn etwas hakt: Tabelle „Wenn etwas schiefgeht“ in [docs/prototyp-ki-arbeitsblatt.md](docs/prototyp-ki-arbeitsblatt.md#43-wenn-etwas-schiefgeht).
Welche Einstellungen gute Ergebnisse bringen: [Abschnitt 10 der Doku](docs/prototyp-ki-arbeitsblatt.md#10-einstellungen-und-tipps-für-gute-ergebnisse).

### So hängt es zusammen

```mermaid
flowchart LR
    B["Browser<br/>Seite KI-Erstellung"] -- "Lernziel, Stufe, Format, Sprache" --> S["Backend<br/>Express, Port 3000"]
    S -- "Prompt + JSON-Schema" --> G["Google Gemini<br/>Sprachmodell"]
    G -- "Arbeitsblatt als JSON" --> S
    S -- "Arbeitsblatt + Validator-Hinweise" --> B
    B -- "Klick auf .docx" --> S
    S -- "Word-Datei" --> B
```

Ausführliches Diagramm mit allen Dateien: [docs/prototyp-ki-arbeitsblatt.md, Abschnitt 2](docs/prototyp-ki-arbeitsblatt.md#2-ablauf-in-einfachen-worten).

---

## Tech Stack

| Bereich | Technologie |
|---|---|
| Backend | Node.js 22 · Express 4 · JavaScript (ESM) |
| Datenbank | MySQL 8.4 (utf8mb4) |
| Frontend | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 |
| KI | Google Gemini über `@google/genai` (Standard `gemini-3.5-flash`, Fallback `gemini-3.5-flash-lite`; später Azure OpenAI) – austauschbar über `AI_PROVIDER`; ohne API-Key läuft ein Mock |
| Tests Backend | Vitest (Unit) · Supertest (Routen) |
| Tests Frontend | Vitest · React Testing Library |
| E2E | Playwright |
| Infrastruktur | Monorepo · Docker Compose · GitHub Actions |

---

## Schnellstart

```bash
# 1. Konfiguration anlegen
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env

# 2. Stack starten
docker compose up --build
```

| Dienst | URL |
|---|---|
| Frontend | http://localhost:5173 |
| Backend Health | http://localhost:3000/api/health |
| MySQL | localhost:3307 |

Das Frontend öffnet direkt die Seite **Arbeitsblätter**. Eine Anmeldung gibt es im Prototyp
noch nicht; angezeigt wird immer die Beispielnutzerin Celine Hager (Administrator).

Ohne Docker (zwei Terminals; das Backend braucht für die KI-Routen keine MySQL):

```bash
cd apps/backend  && npm ci && npm run dev   # http://localhost:3000 – liest die Root-.env (und optional apps/backend/.env)
cd apps/frontend && npm ci && npm run dev   # http://localhost:5173 – leitet /api an :3000 weiter
```

**Erster Start dauert ca. 1–2 Minuten** (MySQL initialisiert, Images werden gebaut).

---

## Testkonten

`npm run db:seed` legt vier Beispielkonten an. Ihr Startpasswort steht in `SEED_PASSWORT`;
die Vorlage `.env.example` enthält mit `bildungspark-demo` einen bewusst bekannten Wert,
damit Abnahmetest (QS-05), Präsentation und Benutzerhandbuch damit arbeiten können.

| E-Mail | Rolle |
|---|---|
| `c.hager@bildungspark.example` | Admin |
| `a.mustajbegovic@bildungspark.example` | Dozent |
| `t.neumann@bildungspark.example` | Dozent |
| `s.oturucu@bildungspark.example` | Assistenz |

**Startpasswort für alle vier Konten:** `bildungspark-demo`

Konten anlegen (nach `cp .env.example .env`):

```bash
# Ohne Docker (Verbindung aus der .env)
cd apps/backend && npm run db:seed -- --reset

# Mit Docker (SEED_PASSWORT wird aus der .env in den Container übergeben)
docker compose exec backend npm run db:seed -- --reset
```

Seit BE-06/FE-08 startet die Anwendung mit der **Login-Maske** – ohne Konto lässt sie sich nicht mehr benutzen.
Mit einem der vier Konten und dem Startpasswort anmelden; Beispielkonten siehe
[docs/anmeldung-api.md, „Konten zum Ausprobieren“](docs/anmeldung-api.md#konten-zum-ausprobieren).
Das eigene Passwort kann danach unter **Einstellungen → Mein Konto** selbst geändert werden (FE-45, `PUT /api/auth/passwort`).

**Passwort unbekannt?** Wurden die Konten mit einem älteren Seed angelegt (vor OPS-07 gab es ein Zufallspasswort),
ein neues Passwort setzen – ohne die Daten zu löschen:

```bash
# Mit Docker (funktioniert so auch in PowerShell)
docker compose exec -e NEUES_PASSWORT=bildungspark-demo backend npm run passwort:setzen -- --email=c.hager@bildungspark.example

# Ohne Docker
cd apps/backend && NEUES_PASSWORT=bildungspark-demo npm run passwort:setzen -- --email=c.hager@bildungspark.example
```

> ⚠️ **Nur für lokale Entwicklung und Demos.** Die `.example`-Adressen und das bekannte
> Passwort gehören nicht auf einen öffentlich erreichbaren Server. Wird `SEED_PASSWORT`
> aus der `.env` entfernt, erzeugt der Seed ein zufälliges Passwort, das nicht im Log
> steht – die Konten sind dann nicht mehr nachvollziehbar anmeldbar.
>
> **Auf dem Server des Bildungsparks (Übergabe, OPS-06):** In der `.env` die Zeile
> `SEED_PASSWORT=bildungspark-demo` löschen oder durch ein eigenes Passwort ersetzen.
> `docker-compose.yml` setzt bewusst keinen Standardwert (OPS-08): Fehlt der Eintrag,
> bekommen die Konten nie das bekannte Demo-Passwort. Danach mit einem Admin-Konto echte
> Konten anlegen und die Beispielkonten löschen.

---

## ⚠️ Befehle einzeln ausführen

`docker compose up` **blockiert das Terminal** (läuft im Vordergrund). Mehrere
Befehle hintereinander in ein Terminal zu pasten funktioniert deshalb nicht –
der zweite wird nur getippt, nie ausgeführt.

```powershell
# FALSCH – alles landet in einer Eingabe, nur der erste Befehl läuft
docker compose up --build
docker compose --profile prod up --build frontend-prod
docker compose --profile test run --rm e2e

# RICHTIG – einzeln, und mit -d für die Langläufer
docker compose up -d --build
docker compose --profile prod up -d --build frontend-prod
docker compose --profile test run --rm e2e
```

`-d` (detached) ist beim Entwickeln fast immer richtig: das Terminal bleibt frei,
Logs kommen über `docker compose logs -f <dienst>`.

---

## Prototyp KI-Arbeitsblatt

Auf der Seite **KI-Erstellung** wählt man ein Lernziel aus den Lehrplänen des Bildungsparks, dazu
Niveaustufen (T/A/F/B), Format und Sprache. Das Backend baut daraus einen Prompt, lässt Gemini ein
Arbeitsblatt als strukturiertes JSON erzeugen, prüft es gegen ein Schema und einen regelbasierten
Validator und liefert es an das Frontend; ein Klick exportiert es als Word-Datei im Bildungspark-Stil.
Ohne `GEMINI_API_KEY` läuft derselbe Ablauf mit einer festen Beispielantwort (Mock).

| Endpunkt | Zweck |
|---|---|
| `POST /api/ai/arbeitsblatt` | `{ lernziel, stufe, format, sprache, thema?, erwartungen? }` → `{ worksheet, meta }` |
| `POST /api/ai/arbeitsblatt/docx` | `{ worksheet }` → Word-Datei |

| `GET /api/lehrplaene` | Lernziele der Lehrpläne aus der Datenbank (Migration 005), sonst aus `data/lehrplaene.json`; leer, solange `npm run import:lehrplaene` nicht gelaufen ist |

**Dashboard (BE-07):** `GET /api/dashboard` liefert Arbeitsblattzahlen je Status, Kennzahlen zu nicht archivierten
Arbeitsblättern, die Anzahl Teilnehmender mit aktiver Lernstation und bis zu fünf zuletzt geänderte Arbeitsblätter
mit ihrer letzten Aktion. Archivierte Arbeitsblätter sind in `proStatus.archiviert` und
`gesamtInklusiveArchiviert` enthalten, nicht in `arbeitsblaetter.gesamt`.

**Teilnehmende (BE-02):** `GET/POST /api/teilnehmende`, `GET/PUT/DELETE /api/teilnehmende/:kennung` speichern
pseudonymisierte Profile (Kennung wie `IW3-4421`, keine Namen) mit ihrem Lernweg je Berufsfeld –
Details: **[docs/persistenz-teilnehmende.md](docs/persistenz-teilnehmende.md)** und **[Datenschutz/Löschung (BE-08)](docs/datenschutz-loeschkonzept-logging.md)**.

**Benutzerverwaltung (BE-03):** `GET/POST /api/benutzer`, `GET/PATCH/DELETE /api/benutzer/:id` verwalten die
Mitarbeiterkonten (Passwörter als scrypt-Hash; letztes Admin-Konto geschützt) – Details:
**[docs/benutzerverwaltung-api.md](docs/benutzerverwaltung-api.md)**.

**Anmeldung (BE-01, BE-06, FE-08):** `POST /api/auth/login` liefert ein JWT, `GET /api/auth/me` das eigene Konto; das Frontend
zeigt ohne Anmeldung die Login-Maske und schickt das Token als `Authorization: Bearer …` mit (`lib/api.ts`).
Ohne Token antworten alle Routen außer `/api/health` und `/api/auth/login` mit `401` –
Details: **[docs/anmeldung-api.md](docs/anmeldung-api.md)**.

**Einstellungen (FE-20):** `GET/PUT /api/einstellungen` speichert die Oberflächen-Einstellungen pro Konto in MySQL;
das Frontend lädt sie beim Start und fällt ohne Backend auf den lokalen Stand zurück –
Details: **[docs/einstellungen-api.md](docs/einstellungen-api.md)**.

**Zuordnung & Lernstand (BE-04):** `GET/POST /api/teilnehmende/:kennung/zuordnungen`, `PATCH/DELETE …/zuordnungen/:id`
ordnen gespeicherte Arbeitsblätter Teilnehmenden zu und haken sie ab; `GET /api/teilnehmende/:kennung/lernstand`
(bzw. `/api/teilnehmende/lernstand` für alle) liefert erledigt/offen je Berufsfeld und das nächste Blatt –
Details: **[docs/zuordnungen-lernstand.md](docs/zuordnungen-lernstand.md)**.

**Upload von Arbeitsblättern:** `POST /api/uploads` speichert vorhandene Arbeitsblätter (PDF, Word, Text, Bild bis
20 MB; die Datei als roher Body, Name im Header `X-Dateiname`) oder eingefügten Text; aus Word- und Textdateien wird
der Text gelesen. `GET /api/uploads`, `GET/PATCH/DELETE /api/uploads/:id`, `GET /api/uploads/:id/datei` –
Details: **[docs/uploads-api.md](docs/uploads-api.md)**.

Ablauf, Glossar, Demo-Start (mit und ohne Docker), 5-Minuten-Demo-Skript, bewusste Lücken und
Anleitung zum Ändern des Prompts: **[docs/prototyp-ki-arbeitsblatt.md](docs/prototyp-ki-arbeitsblatt.md)**.
Der Prompt selbst liegt lesbar in `apps/backend/src/arbeitsblatt/prompts/arbeitsblatt-system.md`.

Optional lädt `npm run import:lehrplaene` (in `apps/backend`) alle 96 Lernziele aus den 14 Lehrplan-DOCX
des Bildungsparks nach `apps/backend/data/lehrplaene.json` (gitignored) und in die Datenbank (Tabellen `lehrplaene`,
`lernziele`, `lernziel_niveaus`); das Dropdown im Frontend nutzt sie dann statt der 12 Beispiel-Lernziele.
Ohne DOCX übernimmt `npm run db:seed` eine vorhandene JSON-Datei in die Datenbank –
Details: **[docs/lehrplaene-datenbank.md](docs/lehrplaene-datenbank.md)**.

---

## Produktivbetrieb (Server des Bildungsparks)

Für den Server gibt es eine eigene Ergänzung `docker-compose.prod.yml` und die Vorlage
`.env.produktion.example` (OPS-10): Backend im Produktionsmodus, Frontend als nginx-Build,
Datenbank und Backend nicht von außen erreichbar, Pflicht-Passwörter ohne Standardwert.

```bash
cp .env.produktion.example .env      # Werte eintragen
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Erstes Admin-Konto, Lehrpläne, Backups und Updates: **[docs/produktivbetrieb.md](docs/produktivbetrieb.md)**.
`npm run db:seed` und die Testkonten oben sind nur für Entwicklung und Demo.

## Ports und Profile

| Port | Dienst | Profil | Startbefehl |
|---|---|---|---|
| 5173 | Frontend (Vite, Hot Reload) | Standard | `docker compose up -d` |
| 3000 | Backend API | Standard | `docker compose up -d` |
| 3307 | MySQL | Standard | `docker compose up -d` |
| 8080 | Frontend (Nginx-Build) | `prod` | `docker compose --profile prod up -d frontend-prod` |
| 8443 | Altes React-Mockup | `legacy` | `docker compose --profile legacy up -d mockup` |

**Nur Ports der aktiven Profile sind erreichbar.** `docker compose up -d`
startet 5173, 3000 und 3307 – **nicht** 8080 und 8443. Die beiden anderen
brauchen ihr Profil ausdrücklich.

### Zu Port 3307 (MySQL)

MySQL ist **kein HTTP-Dienst**. Im Browser zeigt `localhost:3307` deshalb
nichts – das ist kein Fehler, sondern erwartet. Teste von PowerShell:

```powershell
Test-NetConnection -ComputerName localhost -Port 3307
```

Oder direkt eine Abfrage:

```powershell
docker exec bp-mysql mysql -u root -proot-dev `
  -e "SELECT @@character_set_server, DATABASE();"
```

Mit einem MySQL-Client (DBeaver, MySQL Workbench, VSCode-Extension):
Host `localhost`, Port `3307`, User `root`, Passwort `root-dev`.

### Zu Port 3000 (Backend)

`http://localhost:3000` gibt **HTTP 404** – richtig so. Es gibt keine Route
auf `/`, die API liegt unter `/api`. Nutze `http://localhost:3000/api/health`.

---

## Befehle

```bash
# --- Entwicklung ---
docker compose up -d --build         # alles starten (detached)
docker compose logs -f backend       # Backend-Log
docker compose ps                    # Status + Ports
docker compose restart backend       # Backend neu starten
docker compose stop                  # stoppen (Daten bleiben)
docker compose down                  # Container entfernen (Daten bleiben)
docker compose down -v               # + Datenbank leeren

# --- Tests (jeder Befehl startet den Stack bei Bedarf selbst) ---
docker compose --profile test run --rm backend-test
docker compose --profile test run --rm frontend-test
docker compose --profile test run --rm e2e

# --- Alles gleichzeitig (fuer die Demo) ---
docker compose --profile prod --profile legacy up -d --build
# → 5173 Dev · 8080 Prod · 8443 Mockup · 3000 API · 3307 MySQL

# --- Ohne Docker (wenn MySQL lokal laeuft) ---
npm run dev:backend
npm run dev:frontend

# --- Datenbank (in apps/backend; Verbindung aus der .env) ---
npm run db:migrate                 # Schema anlegen/aktualisieren (db/migrations/*.sql, laeuft auch beim Start)
npm run db:seed                    # Beispiel-Arbeitsblaetter (24 mit Lehrplan-Import, sonst 16) + Testkonten (SEED_PASSWORT), nur in eine leere Tabelle
npm run db:seed -- --reset         # alles loeschen und neu befuellen
```

---

## Tests lokal ohne Docker

Schnellster Feedback-Loop, kein Container-Overhead:

```bash
cd apps/backend  && npm ci && npm run test:run    # Vitest + Supertest
cd apps/frontend && npm ci && npm run test:run    # Vitest + React Testing Library
cd e2e           && npm ci && npm run install:browsers && npm run test
```

Backend-Integrationstests brauchen eine MySQL. Ohne `DB_HOST` werden sie
**übersprungen statt rot** – so bleibt `npm test` auch ohne DB nutzbar. Mit laufendem
Compose-Dienst `db` laufen sie so gegen die Testdatenbank:

```bash
cd apps/backend && DB_HOST=127.0.0.1 DB_PORT=3307 DB_NAME=bildungspark_test DB_USER=bildungspark DB_PASSWORD=bildungspark-dev npm run test:run
```

Die E2E-Tests starten das Frontend zwar selbst (`webServer` in `playwright.config.js`),
brauchen aber ein laufendes Backend **mit** erreichbarer MySQL auf Port 3000 – der
`global-setup` bricht sonst ab. Ohne Docker also vorher `npm run dev:backend` mit lokaler MySQL.

Barrierefreiheit (WCAG 2.1 AA): Ergebnis der Prüfung, Farbregeln für neue Oberflächen und
was noch manuell zu testen ist stehen in **[docs/barrierefreiheit.md](docs/barrierefreiheit.md)** (FE-15).

---

## Projektstruktur

```
.
├── apps/
│   ├── backend/              Express-API (JavaScript, ESM)
│   │   ├── src/
│   │   │   ├── index.js          Server-Start (bindet den Port)
│   │   │   ├── app.js            Express-App (exportiert – Supertest lädt sie)
│   │   │   ├── config.js         Env-Konfiguration ohne Secrets
│   │   │   ├── db.js             MySQL-Pool (mysql2/promise)
│   │   │   ├── dashboard/
│   │   │   │   └── repository.js Kennzahlen und letzte Aktivitäten (BE-07)
│   │   │   ├── ai/
│   │   │   │   ├── provider.js   Provider-Abstraktion (Gemini ↔ Azure)
│   │   │   │   ├── gemini.js     Gemini-Adapter (@google/genai, JSON-Schema-Ausgabe)
│   │   │   │   └── azure.js      Azure-OpenAI-Adapter (ungetestet)
│   │   │   ├── arbeitsblatt/
│   │   │   │   ├── schema.js     Schema des Arbeitsblatts (zod + JSON-Schema für Gemini)
│   │   │   │   ├── prompt.js     Prompt-Builder; Regeln in prompts/arbeitsblatt-system.md
│   │   │   │   ├── generate.js   Ablauf Prompt → Gemini → prüfen → Wiederholung → Validator
│   │   │   │   ├── validator.js  Heuristiken (Satzlänge, Aufgabenanzahl, Formate, Verbotsliste)
│   │   │   │   ├── mock.js       Beispiel-Arbeitsblatt ohne API-Key
│   │   │   │   └── docx.js       Word-Export
│   │   │   ├── lehrplan/
│   │   │   │   ├── parser.js     DOCX-Parser der Lehrpläne (für scripts/import-lehrplaene.js)
│   │   │   │   ├── repository.js Lehrpläne in MySQL lesen/ersetzen (Migration 005)
│   │   │   │   ├── schema.js     Prüfung der Importdaten
│   │   │   │   └── seed.js       data/lehrplaene.json -> Datenbank (npm run db:seed)
│   │   │   └── routes/
│   │   │       ├── health.js     GET /api/health
│   │   │       ├── ai.js         GET /api/ai/status, POST /api/ai/generate
│   │   │       ├── arbeitsblatt.js  POST /api/ai/arbeitsblatt, POST /api/ai/arbeitsblatt/docx
│   │   │       ├── lehrplaene.js    GET /api/lehrplaene (aus der Datenbank, sonst data/lehrplaene.json)
│   │   │       ├── teilnehmende.js  /api/teilnehmende (Profile + Lernweg, BE-02)
│   │   │       ├── benutzer.js      /api/benutzer (Mitarbeiterkonten, BE-03)
│   │   │       ├── auth.js          /api/auth/login, /api/auth/me (Anmeldung, BE-01; Token-Prüfung in src/auth/)
│   │   │       ├── dashboard.js     GET /api/dashboard (BE-07)
│   │   │       └── zuordnungen.js   /api/teilnehmende/…/zuordnungen, …/lernstand (BE-04; Regeln in src/zuordnungen/)
│   │   └── tests/
│   │       ├── unit/             Vitest, ohne DB (laufen immer im Mock-Modus)
│   │       ├── integration/      Supertest (+ echte MySQL für db.test.js)
│   │       └── fixtures/         Testdaten (Lernziel, Arbeitsblatt)
│   │
│   └── frontend/             Prototyp-Frontend (React + TypeScript)
│       ├── src/
│       │   ├── main.tsx          Einstieg
│       │   ├── App.tsx           Navigation und Seitenwahl
│       │   ├── types.ts          Gemeinsame Typen (Level, Format, Worksheet …)
│       │   ├── data/             Beispieldaten (aus den Lehrplänen) und Konstanten
│       │   ├── lib/              Filter, Word-Export, Datum, Simulation, api.ts (Backend-Aufrufe)
│       │   ├── components/       Wiederverwendbare Bausteine (Auswahl, Panels)
│       │   ├── layout/           Seitenleiste und Kopfzeile
│       │   └── pages/
│       │       ├── arbeitsblaetter/  Liste, Upload, Vorschau, Verlauf, Anpassen
│       │       ├── ki-erstellung/    Formular, Websuche, Ergebnis (GeneratedWorksheetCard)
│       │       ├── dashboard/        Kennzahlen, Niveaustufen, Personas, zuletzt bearbeitet
│       │       ├── lehrplaene/       Curriculum-Bibliothek, Online-Vorschau, Word-Export, → KI-Erstellung
│       │       ├── teilnehmende/     Anonyme Profile, Lernweg, Anlegen/Bearbeiten, Zuweisen
│       │       ├── benutzerverwaltung/ Mitarbeiter-Zugänge (nur Admin)
│       │       └── einstellungen/    Darstellung, Sprache, KI, Sitzung, Mein Konto
│       └── tests/unit/       Vitest + React Testing Library (jsdom)
│
├── e2e/                     Playwright-Tests
│   ├── playwright.config.js
│   └── tests/
│       ├── global-setup.js       Prüft die Kette VOR dem ersten Test
│       └── smoke.spec.js         Smoke-Test der Infrastruktur
│
├── docker/
│   └── mysql/
│       ├── init/01-init.sql      Datenbanken + Schema (nur beim 1. Start)
│       └── conf.d/               utf8mb4, Strict-Mode
│
├── ArbeitsblattverwaltungMockup/   Altes React/TS-Mockup aus Figma Make (nur --profile legacy)
├── docs/
│   ├── fachliche-grundlagen.md      Belegte Fakten, Annahmen, offene Fragen (Quelle für Seeds und Prompts)
│   ├── prototyp-ki-arbeitsblatt.md  Prototyp KI-Arbeitsblatt: Ablauf, Glossar, Demo-Start, Demo-Skript
│   └── user-stories-arbeitsblaetter.md   Mockup-Analyse und Ticket-Vorschlag vom 12.10.
├── docker-compose.yml
└── .github/workflows/ci.yml
```

---

## Wichtige Umgebungsvariablen

| Variable | Standard | Bedeutung |
|---|---|---|
| `MYSQL_PASSWORD` | `bildungspark-dev` | DB-Passwort des App-Users |
| `MYSQL_PORT` | `3307` | Host-Port (3306 ist oft belegt) |
| `DB_HOST` | `db` | **Im Compose `db`, nicht `localhost`**; ohne Docker `127.0.0.1` |
| `DB_PORT` | `MYSQL_PORT` (3307) | Ohne Docker: Host-Port des Compose-Dienstes `db`; eigene MySQL meist `3306` |
| `AI_PROVIDER` | `gemini` | `gemini` \| `azure` |
| `GEMINI_API_KEY` | leer | Ohne Key läuft KI im Mock-Modus |
| `GEMINI_MODEL` | `gemini-3.5-flash` | `gemini-2.5-flash` ist seit Oktober 2026 für neue Keys nicht mehr verfügbar |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.5-flash-lite` | Wird einmalig versucht, wenn das Modell mit 503 (überlastet) antwortet |
| `AI_TIMEOUT_MS` | `180000` | Zeitlimit je Generierungsauftrag |
| `VITE_ALLOWED_HOSTS` | `true` | Erlaubt Zugriff über LAN-IP im Team |
| `VITE_IMPRESSUM_URL`, `VITE_DATENSCHUTZ_URL` | leer | Links in der Fußleiste zu Impressum und Datenschutz des Bildungsparks (FE-32); ohne Wert kein Link. Werden beim Build eingebaut. |

### Secrets

Regel: **Keine Passwörter, Keys oder Tokens im Code, in Commits, Chats oder Screenshots.**
Echte Werte stehen nur in der lokalen `.env` (in `.gitignore`) oder in GitHub Secrets.

| Secret | Wo | Hinweis |
|---|---|---|
| `GEMINI_API_KEY` | lokale `.env` | Jede Person erzeugt ihren eigenen Key (Google AI Studio). Bei Leak: Key widerrufen, neu erzeugen. |
| `JWT_SECRET` | lokale `.env`, in Produktion Pflicht | Bei `NODE_ENV=production` bricht das Backend ohne Wert ab. Erzeugen: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD` | lokale `.env` | Die Dev-Defaults (`root-dev`, `bildungspark-dev`) nur auf dem eigenen Rechner nutzen, nie auf erreichbaren Servern. |
| `SEED_PASSWORT` | lokale `.env` (optional) | Startpasswort der Seed-Konten; `.env.example` setzt `bildungspark-demo` für Demo und Abnahme (siehe „Testkonten“). Ohne Wert: Zufallspasswort, nicht im Log – auch im Docker-Container, `docker-compose.yml` hat keinen Standardwert (OPS-08). Auf dem Server leer lassen oder eigenes Passwort. |
| `AZURE_OPENAI_API_KEY`, `SERPAPI_API_KEY` | lokale `.env` | Bisher ungenutzt bzw. spätere Phase. |

Es gibt aktuell keinen Server. Sobald eine Dev-Stage in GitHub Actions läuft, werden die Werte unter
*Settings → Secrets and variables → Actions* angelegt (Admin-Recht nötig) und im Workflow über
`${{ secrets.NAME }}` gelesen. Die DB-Passwörter in `ci.yml` gehören zu Wegwerf-Containern.

> **Ohne `GEMINI_API_KEY` läuft die KI im Mock-Modus.** Das ist Absicht:
> So laufen Frontend, Supertest und Playwright ohne API-Key und ohne Kosten.
> Das Backend liest ohne Docker zuerst `apps/backend/.env` (optional), dann die Root-`.env`;
> die erste gesetzte Variable gewinnt. Eine einzige `.env` im Root reicht also für Docker und `npm run dev`.
> Die Backend-Tests leeren den Key zusätzlich selbst (`vitest.config.js`), damit kein
> Testlauf Gemini-Kontingent verbraucht – auch wenn lokal eine `.env` liegt.

---

## KI-Provider wechseln (Gemini → Azure)

Der Aufrufer benutzt immer `generateText()`. Der Wechsel ist eine `.env`-Änderung:

```dotenv
AI_PROVIDER=azure
AZURE_OPENAI_ENDPOINT=https://<resource>.openai.azure.com
AZURE_OPENAI_API_KEY=<key>
AZURE_OPENAI_DEPLOYMENT=<deployment-name>
```

Vorher das SDK installieren (`@google/genai` für Gemini ist bereits installiert):

```bash
cd apps/backend
npm i @azure/openai
```

Der Azure-Adapter ist nur strukturell vorbereitet und noch nicht gegen einen echten Tenant getestet.

---

## Fehlerbehebung

### `data directory /var/lib/mysql/ is unusable`

MySQL ist beim ersten Start mit einer ungültigen Konfiguration abgestürzt und
hat einen kaputten Datenordner im Volume hinterlassen. Das Volume muss weg:

```bash
docker compose down
docker volume rm bildungspark_mysql_data
docker compose up --build
```

### Nach neuen npm-Paketen: `Cannot find package ...`

Ein `docker compose up --build` baut zwar das Image neu, **ersetzt aber kein
vorhandenes benanntes `node_modules`-Volume**. Das Volume verdeckt dann die
frisch installierten Pakete aus dem Image. Typisches Symptom:

```
Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'axios'
  imported from /app/src/web-search/service.js
```

Dann das betroffene Volume einmalig neu aufbauen (die Datenbank bleibt erhalten):

```bash
docker compose rm -sf backend
docker volume rm bildungspark_backend_node_modules
docker compose up -d --build backend
```

Für das Frontend analog mit `frontend` und
`bildungspark_frontend_react_node_modules`.

### Backend läuft nach Code-Änderungen noch mit altem Stand

Unter Docker Desktop für Windows meldet `node --watch` Änderungen an
Bind-Mounts nicht zuverlässig. Das Backend antwortet dann weiter mit dem Code
vom letzten Start – bei der Websuche z. B. mit einer alten Fehlermeldung,
obwohl die Suche im Quellcode längst funktioniert.

Nach Änderungen am Backend-Code deshalb neu starten und den Log prüfen:

```bash
docker compose restart backend
docker compose logs -f backend
```

Erwartet ist bei erfolgreicher Suche eine Zeile wie
`[web-search] Fallback über yahooSearch: 7 Treffer`. Das Frontend (Vite) nutzt
dagegen Polling und lädt automatisch neu.

### Nach einem Stack-Wechsel: alte Volumes entfernen

**Benanntes `node_modules`-Volume:** Docker kopiert beim ersten Start den Inhalt
aus dem Image in ein leeres Volume. Enthält das Volume schon Dateien aus einem
**früheren** Stack, bleiben die stehen und überschreiben die neuen Pakete. Symptom:

```
Cannot find module '@rolldown/binding-linux-x64-gnu'
  /app/node_modules/.pnpm/rolldown@1.0.0-rc.12/...
```

Das ist kein Code-Fehler, sondern ein Altlasten-Volume. Nach jedem Wechsel der
Ordnerstruktur:

```bash
docker compose down
docker volume ls --filter name=bildungspark   # pruefen, was noch da ist
docker volume rm bildungspark_frontend_react_node_modules
docker compose up --build
```

### `World-writable config file ... is ignored`

MySQL ignoriert Konfigurationsdateien, die nicht die Rechte `644` haben. Unter
Docker Desktop für Windows landen Bind-Mounts mit `777`, die `.cnf` wird dann
verworfen – **ohne Fehlermeldung im Alltag**. Deshalb liegt die MySQL-Konfig
im Image (`docker/mysql/Dockerfile`) statt als Mount.

### Frontend erreicht das Backend nicht (500)

Immer `backend:3000`, nie `localhost:3000` – `localhost` ist der eigene
Container. Steht in `VITE_PROXY_TARGET` in der `docker-compose.yml`.

### E2E-Tests finden kein `node_modules`

Das E2E-Image installiert `@playwright/test` beim Build (`e2e/Dockerfile`), ein
Volume gibt es dafür nicht. Nach Änderungen an `e2e/package.json` das Image neu bauen:

```bash
docker compose --profile test build e2e
```

### Kompletter Neustart (Daten weg)

```bash
docker compose down -v && docker compose up --build
```

---

## Noch offen

- [x] Repository-Layer für Arbeitsblätter (`mysql2`), Migrationen und Seed – siehe `docs/persistenz-arbeitsblaetter.md` (28.10.)
- [x] Auth (JWT) für Dozent/Assistent/Admin – Backend (`/api/auth`, BE-01), Login-Maske (FE-08) und Pflicht-Anmeldung (BE-06)
- [x] Entscheidung: Frontend bleibt React (TypeScript), aufgebaut aus dem Mockup
- [x] `apps/frontend/package-lock.json` erzeugt und committet
- [ ] Frontend an das Backend anbinden (Arbeitsblätter, Anmeldung) – **KI-Erstellung ist angebunden (22.10.), Liste/Speichern/Bearbeiten der Arbeitsblätter seit FE-23**; Login-Maske seit FE-08
- [x] Generierte Arbeitsblätter speichern, bearbeiten und freigeben – Backend `/api/arbeitsblaetter` (28.10.) und Frontend-Anbindung (Speichern, Liste, Bearbeiten, Archivieren)
- [x] Lehrplan-Import (96 Lernziele aus den 14 DOCX) per `npm run import:lehrplaene` – lokal, Datei bleibt außerhalb von Git; seit 03.11. auch in der Datenbank (Migration 005, `docs/lehrplaene-datenbank.md`)
- [x] Seiten Dashboard, Teilnehmende, Benutzerverwaltung, Einstellungen (Frontend, Beispieldaten)
- [ ] Teilnehmende, Mitarbeiterkonten und Einstellungen im Backend speichern – **Teilnehmende (FE-12) und Benutzerverwaltung (FE-09) sind angebunden**, Einstellungen (BE-09) offen
- [x] Lernstand anzeigen und Arbeitsblätter zuordnen – Backend (`/api/teilnehmende/:kennung/zuordnungen`, `/lernstand`, BE-04, 03.11.) und Frontend-Anbindung (FE-11, 15.11.)
- [x] Vorhandene Arbeitsblätter hochladen und anpassen – `/api/uploads` (12.11.), Upload als Vorlage (FE-05) und „✦ Anpassen“ (FE-23, 15.11.)
- [x] Seite „Berichte“ entfernt (war nur ein Platzhalter; Lernstand steht auf Dashboard und Teilnehmende)
- [ ] Berichte & Auswertungen fachlich festlegen und umsetzen
- [x] Seite **Lehrpläne** (Projektauftrag Teilziel 3, Use Cases UC-03/UC-06) – nach Figma-Mockup Version 41
- [ ] Buttons ohne Funktion: Varianten-Generierung aus Websuchtreffern und „Alle zur Bibliothek hinzufügen“ in den Suchtreffern
- [x] Backend-Skripte `db:migrate` und `db:seed` (28.10.); ein `db:reset` ist `docker compose down -v` bzw. `npm run db:seed -- --reset`
- [x] `@google/genai` installiert und gegen die echte API getestet (22.10.); `@azure/openai` später
- [ ] Playwright-Version in `e2e/package.json` und `e2e/Dockerfile` synchron halten (aktuell 1.49.1)
- [x] `docker/mysql/init` legt nur noch Datenbanken und Rechte an; Tabellen kommen aus `apps/backend/db/migrations` (28.10.)
- [ ] Stufenbezeichnungen T/A/F/B und Liste der Berufsfelder vom Bildungspark bestätigen lassen (siehe `docs/fachliche-grundlagen.md`)
- [ ] `ArbeitsblattverwaltungMockup/src/imports/*.pdf` sind Git-LFS-Zeiger ohne hinterlegte Objekte – LFS einrichten oder Dateien entfernen

---

*Stack-Anpassung: 16.10.2026 · Bereinigung von Beispieldaten und Dokumentation: 22.10.2026 · Prototyp KI-Arbeitsblatt: 22.10.2026 · Arbeitsblätter speichern (MySQL): 28.10.2026*
