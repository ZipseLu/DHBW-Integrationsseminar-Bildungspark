# Produktivbetrieb beim Bildungspark (OPS-09, OPS-10)

Diese Anleitung beschreibt, wie die Arbeitsblattverwaltung auf einem Server des Bildungsparks
läuft. Für die Entwicklung bleibt alles wie in der README (`docker compose up`).

## Was im Produktivbetrieb anders ist

| | Entwicklung (`docker-compose.yml`) | Produktion (`+ docker-compose.prod.yml`) |
|---|---|---|
| Backend | `npm run dev`, Quellcode eingehängt, `NODE_ENV=development` | Produktions-Image (`apps/backend/Dockerfile`, Stage `prod`), `NODE_ENV=production`, läuft nicht als root |
| Frontend | Vite-Dev-Server (Port 5173) | fertiger Build hinter nginx (`frontend-prod`, Port `FRONTEND_PROD_PORT`) |
| Von außen erreichbar | Frontend, Backend (3000), Datenbank (3307) | **nur** nginx; `/api` leitet nginx intern an das Backend weiter |
| Passwörter, `JWT_SECRET` | Standardwerte für die Entwicklung | **Pflicht**, kein Standardwert – fehlt einer, bricht `docker compose` ab |
| Prüfung beim Start | – | Backend startet nicht mit dem Entwicklungs-Schlüssel, einem `JWT_SECRET` unter 32 Zeichen oder dem bekannten Datenbank-Passwort |

## 1. Voraussetzungen

- Docker mit Docker Compose ab Version 2.24 (`docker compose version`)
- Das Repository auf dem Server (`git clone …`)
- Für HTTPS: der vorhandene Reverse-Proxy des Bildungsparks leitet die Adresse der Anwendung an
  `http://<server>:FRONTEND_PROD_PORT` weiter. Die Anwendung selbst spricht nur HTTP.

## 2. `.env` anlegen

```bash
cp .env.produktion.example .env
```

Alle Werte mit `<…>` ersetzen:

| Variable | Wert |
|---|---|
| `PUBLIC_FRONTEND_URL` | Adresse, unter der die Lehrkräfte die Anwendung öffnen, z. B. `https://arbeitsblaetter.bildungspark.de` |
| `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD` | eigene Passwörter, z. B. `openssl rand -base64 24` |
| `JWT_SECRET` | mindestens 32 zufällige Zeichen: `openssl rand -base64 48` |
| `GEMINI_API_KEY` | Schlüssel für die KI-Erstellung (Google AI Studio) |
| `VITE_IMPRESSUM_URL`, `VITE_DATENSCHUTZ_URL` | Links in der Fußleiste (FE-32); werden beim Build eingebaut |

Die `.env` enthält Geheimnisse: nicht einchecken, nicht weitergeben, nur für das Betriebsteam lesbar
(`chmod 600 .env`).

## 3. Starten

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
```

Gestartet werden `db`, `backend`, `frontend-prod` und `db-backup`. Das Backend bringt das
Datenbankschema beim Start selbst auf den neuesten Stand (Migrationen). Läuft alles, meldet `ps`
alle Dienste als `healthy`, und die Anwendung ist unter `PUBLIC_FRONTEND_URL` erreichbar.

Tipp: Mit `export COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml` (Linux) entfällt das
doppelte `-f` bei allen weiteren Befehlen.

## 4. Erstes Admin-Konto anlegen

`npm run db:seed` ist nur für Entwicklung und Demo – es legt Beispiel-Teilnehmende,
Beispiel-Arbeitsblätter und Beispielkonten an. Auf dem Server stattdessen nur ein Admin-Konto:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec \
  -e ADMIN_PASSWORT='<sicheres Passwort>' backend \
  node scripts/admin-anlegen.js --name="Vorname Nachname" --email=name@bildungspark.de
```

Danach mit diesem Konto anmelden und alle weiteren Konten in der **Benutzerverwaltung** anlegen.

## 5. Lehrpläne einspielen

Entweder in der Anwendung: Seite **Lehrpläne → „+ Lehrplan hinzufügen“** (FE-34), eine Word-Datei
nach der anderen. Oder alle auf einmal mit dem Import-Skript; dafür den Ordner mit den Word-Dateien
in den Container einhängen:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml run --rm \
  -v /pfad/zu/den/lehrplaenen:/lehrplaene:ro backend \
  node scripts/import-lehrplaene.js /lehrplaene
```

Achtung: Das Import-Skript ersetzt den kompletten Lehrplan-Bestand (siehe
`docs/lehrplaene-datenbank.md`). Erst importieren, dann einzelne Lehrpläne in der Anwendung ergänzen.

## 6. Backups

Der Dienst `db-backup` sichert die Datenbank täglich um `BACKUP_HOUR` Uhr nach `./backups` und
behält die Sicherungen `BACKUP_RETENTION_DAYS` Tage. Wiederherstellen und manuelles Backup:
`docs/datenbank-backup.md`. Den Ordner `./backups` zusätzlich in die Server-Sicherung des
Bildungsparks aufnehmen.

## 7. Aktualisieren

```bash
git pull
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Die Daten liegen im Docker-Volume `mysql_data` und bleiben bei Updates erhalten. Vorher ein
manuelles Backup ist trotzdem sinnvoll (`docs/datenbank-backup.md`).

## Häufige Meldungen

| Meldung | Ursache |
|---|---|
| `required variable JWT_SECRET is missing a value` (ebenso `MYSQL_PASSWORD`, …) | Wert in der `.env` fehlt |
| Backend startet nicht: `JWT_SECRET fehlt oder ist unsicher` | Schlüssel kürzer als 32 Zeichen oder der Entwicklungs-Schlüssel |
| Backend startet nicht: `DB_PASSWORD fehlt oder ist das bekannte Entwicklungs-Passwort` | `MYSQL_PASSWORD` ist `bildungspark-dev`, `root-dev` oder noch der Platzhalter `<…>` |
| Anmeldung im Browser schlägt mit CORS-Fehler fehl | `PUBLIC_FRONTEND_URL` stimmt nicht mit der Adresse im Browser überein |
| Fußleiste ohne Impressum/Datenschutz | `VITE_…_URL` fehlen – eintragen und mit `--build` neu starten |
| `container bp-mysql is unhealthy` | Das Volume `mysql_data` wurde früher mit anderen Passwörtern angelegt (z. B. aus der Entwicklung). MySQL übernimmt `MYSQL_ROOT_PASSWORD`/`MYSQL_PASSWORD` nur beim allerersten Start. Auf einem neuen Server tritt das nicht auf; auf einem Entwicklungsrechner zum Ausprobieren einen eigenen Projektnamen verwenden (`docker compose -p bp-prodtest …`), dann bekommt der Test eigene, leere Volumes |
| Im Backend-Log: `[migrate] übersprungen, existiert schon (ER_DUP_FIELDNAME): 006_…` | Kein Fehler. Die Spalte, der Index oder die Tabelle war schon da (z. B. von Hand angelegt oder ein früherer Lauf wurde abgebrochen, bevor die Migration eingetragen war). Der Schritt gilt als erledigt, die Migration wird eingetragen und die nächsten laufen weiter (BE-20) |
| Backend-Log: `Migration 0xx_… fehlgeschlagen bei "…"` | Ein echter Fehler in der Migration. Das Backend startet trotzdem, aber spätere Migrationen fehlen und Seiten, die sie brauchen, melden Fehler. Meldung an das Entwicklungsteam geben; nichts in `schema_migrations` von Hand ändern |
