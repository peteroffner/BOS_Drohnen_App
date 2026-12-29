# Backend (Supabase), Login, Rollen, Offline-Sync – Design (Phase 2)

Entscheidungen (12.11.2026): eigenes Supabase-Projekt (Region EU/Frankfurt) · **Offline-first mit Synchronisation** · neue Benutzer **nur per Einladung durch Admin**.

## Betriebsarten
| Modus | Wann | Verhalten |
|---|---|---|
| **Lokal** | `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` nicht gesetzt | wie Phase 1, kein Login, alle Rechte (`darf(null, …) === true`) |
| **Cloud** | beide Variablen gesetzt | Login Pflicht, Rolle aus Mitgliedschaft, Dexie bleibt lokaler Speicher, Sync mit Supabase |

`src/lib/supabase.ts` exportiert `supabase` (Client oder `null`) und `CLOUD = supabase !== null`.

## Datenbank (Postgres)
Fachdaten werden als **Dokument (jsonb)** gespeichert – genau das Objekt aus `src/db/types.ts`. Damit bleibt das Datenmodell an einer Stelle, und der Sync ist generisch.

Synchronisierte Tabellen (Name = Dexie-Tabelle): `organisationen`, `piloten`, `geraete`, `einsaetze`, `wartungen`, `maengel`, `ausleihen` (Verleih, seit Migration 0003)

| Spalte | Typ | Bedeutung |
|---|---|---|
| `id` | uuid PK | = `data.id` |
| `org_id` | uuid FK organisationen | = `data.orgId` (bei `organisationen`: = id) |
| `data` | jsonb | vollständiges Objekt |
| `deleted` | bool default false | Löschungen als Grabstein (Sync) |
| `created_by` / `created_at` | uuid / timestamptz | per Default/Trigger, unveränderlich |
| `updated_by` / `updated_at` | uuid / timestamptz | **vom Server per Trigger gesetzt** (`now()`, `auth.uid()`) – Grundlage des Pull-Cursors |

Verwaltungstabellen:
- `mitglieder(org_id, user_id, rolle, pilot_id null, email, anzeigename, erstellt_am)` – PK (org_id, user_id). Phase 2: ein Benutzer gehört genau einer Organisation.
- `einladungen(id, org_id, email lower, rolle, pilot_id null, erstellt_von, erstellt_am, angenommen_am null)`.

Funktionen / Trigger:
- `organisation_anlegen(name, typ, bezirk, bundesland)` RPC (security definer): legt Organisation an und den Aufrufer als `admin` – nur wenn er noch keiner Organisation angehört (Erst-Einrichtung).
- Trigger auf `auth.users` (insert) **und** RPC `einladung_annehmen()`: offene Einladung mit gleicher E-Mail → Mitgliedschaft mit Rolle/Pilot anlegen, `angenommen_am` setzen.
- Hilfsfunktionen `meine_org()`, `meine_rolle()`, `mein_pilot()` (security definer, stable) für RLS.
- Integritätstrigger: `org_id` muss zu `data.orgId` passen; `id` = `data.id`; **abgeschlossene Einsätze**: Update nur, wenn sich außer `nachtraege`/`geaendertAm` nichts ändert, kein Löschen; **Freigabe** (`data.freigabe`) und `data.aktiv` eines Piloten nur durch `admin` änderbar; Pilot darf nur seinen eigenen Piloten-Datensatz ändern.

## Rechte (RLS) – siehe `src/lib/rechte.ts`
Lesen: alle Mitglieder der Organisation lesen alle Daten der Organisation.
Schreiben je Tabelle gemäß Matrix in `rechte.ts`:
- `einsaetze`: insert admin/teamleiter/pilot; update/delete admin/teamleiter oder (pilot und eigen: `created_by = auth.uid()` oder `data->rollen->pilot->>pilotId = mein_pilot()` oder ein Flug mit `pilotId = mein_pilot()`).
- `piloten`: admin/teamleiter; pilot nur eigener Datensatz (`id = mein_pilot()`), Freigabe/aktiv nur admin (Trigger).
- `geraete`, `wartungen`: admin/teamleiter. `maengel`: insert admin/teamleiter/pilot, update admin/teamleiter (pilot nur eigene, nicht behobene).
- `organisationen`: update nur admin. `mitglieder`/`einladungen`: lesen alle Mitglieder (eigene Org), schreiben nur admin; ein Admin kann sich nicht selbst die Admin-Rolle entziehen, wenn er der letzte ist.
- `leser`: nur lesen.

## Freischaltungen (Migration `20261229000015_freischaltungen.sql`)
Die **Rolle ist die Obergrenze**; der Administrator kann pro Benutzer Module/Funktionen nur **entziehen** (Admins sind nicht einschränkbar).
- Spalte `mitglieder.entzogen text[]` (Modulschlüssel `modul.<name>` oder Aktionsschlüssel aus `rechte.ts`, max. 100). Kein direktes UPDATE (Spalten-Grant), nur RPC `mitglied_entzogen_setzen(p_user_id, p_entzogen)` (nur admin der gleichen Org, Ziel kein admin, Schlüssel `^([a-z]+\.)?[a-z_]+$`, dedupliziert). Beim Hochstufen zum admin wird die Liste geleert (`tg_mitglied_schutz`).
- Server-Durchsetzung: Trigger `a_modul_sperre` (`tg_modul_schreibschutz`) sperrt SCHREIBEN (insert/update inkl. Grabstein) bei entzogenem Modul: `einsaetze`→`modul.einsaetze`, `piloten`→`modul.piloten`, `geraete/wartungen/maengel/ausleihen`→`modul.geraete`, `reservierungen/termine`→`modul.kalender`. Lesen bleibt erlaubt. Zusätzlich Funktionen: `einsatz.anlegen` (nur Neuanlage), `termin.verwalten`, `reservierung.beantragen`, `wartung.durchfuehren`, `geraet.verleihen`, `mangel.anlegen` (insert), `pilot.verwalten` (fremde Piloten/Neuanlage), `pilot.eigene_stammdaten`.
- Nur im Client durchgesetzt (nicht eindeutig am Schreibvorgang erkennbar): `einsatz.alle_bearbeiten`, `einsatz.eigene_bearbeiten`, `einsatz.nachtrag`, `einsatz.abgeschlossen_bearbeiten`, `einsatz.endgueltig_loeschen`, `geraet.verwalten`, `mangel.beheben`, `reservierung.entscheiden/ausgeben`, `freigabe.erteilen`, `verleih.loeschen`, `export`, `daten.wiederherstellen`; Module `flugbuch`, `karte`, `auswertung`, `benutzer`, `einstellungen` (reine Seiten/Lesezugriffe). Für Admin-Funktionen sorgt weiterhin die Rolle/RLS.
- Client: `darf(rolle, aktion, entzogen)`, `useDarf`, `useModulErlaubt`, Navigation und `ModulGuard` (Route zeigt „Kein Zugriff“). Baum: `src/lib/freigaben.ts`; UI: Benutzerverwaltung → „Freischaltungen“.

## Offline-Sync (Client)
- Dexie bleibt die Datenquelle der UI (`useLiveQuery` unverändert).
- Jede lokale Änderung an den synchronisierten Tabellen landet in einer **Outbox** (Dexie-Tabelle `outbox`: tabelle, id, op `put|delete`, zeit). Erfassung zentral (Dexie-Middleware/Hooks), nicht in den Feature-Modulen.
- **Push**: Outbox in Reihenfolge per `upsert` (`id, org_id, data, deleted`) senden; bei Erfolg Eintrag entfernen; bei RLS-Fehler (42501) Eintrag als „abgelehnt“ markieren und den Datensatz vom Server neu laden (Server gewinnt).
- **Pull**: je Tabelle `updated_at >= cursor` (Cursor = größtes gesehenes `updated_at`, in `einstellungen`), Ergebnis in Dexie schreiben **ohne** Outbox-Eintrag; `deleted = true` → lokal löschen. Datensätze mit offenem Outbox-Eintrag nicht überschreiben (lokale Änderung gewinnt bis zum Push).
- Auslöser: Login/Start, alle 60 s, `online`-Event, Supabase Realtime (Postgres Changes) auf die Tabellen, Button „Jetzt synchronisieren“.
- Konflikte: last-write-wins pro Datensatz (Server-Reihenfolge). Abgeschlossene Einsätze schützt der Server.
- Status für die UI: online/offline, Anzahl ausstehender Änderungen, letzter erfolgreicher Sync, Fehler.
- Abmelden: bei ausstehenden Änderungen warnen; danach lokale Daten löschen (geteilte Geräte).
- Erstmalige Anmeldung eines Admins mit vorhandenen lokalen Daten (Phase 1): Angebot „Lokale Daten in die Cloud übernehmen“ (orgId umschreiben, alles in die Outbox).

## Konfiguration
- `.env.local` (lokal, nicht im Git) bzw. GitHub-Repo-Variablen `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` für den Pages-Build. Der Anon-/Publishable-Key ist öffentlich; der **service_role-Key gehört niemals in den Client oder ins Repo**.
- Migrationen: `supabase/migrations/*.sql`, RLS-Tests: `supabase/tests/*.sql`.
- Auth-Einstellungen im Supabase-Dashboard: E-Mail/Passwort aktiv, Site-URL = `https://peteroffner.github.io/BOS_Drohnen_App/`, Redirect-URLs inkl. `http://localhost:5173/**`.

## Push & Foto-Löschung (Migration `20261229000017_push.sql`, Edge Function `lage-aufraeumen`)
Fotos der Einsatzleitung (Bucket `lage-medien`, Tabelle `lage_medien`) werden **höchstens 7 Tage** aufbewahrt; etwa 24 Stunden vor dem Löschen gibt es eine Push-Benachrichtigung.

**Ablauf.** `pg_cron` ruft um 06:15 und 18:15 UTC über `pg_net` die Function auf. Sie
- löscht Fotos, deren `loeschenAb` (spätestens `erstelltAm` + 7 Tage) vor dem nächsten Lauf liegt (also bis zu 12 h früher), setzt `deleted = true` und leert `data.pfad`;
- löscht als Sicherheitsnetz jede Datei im Bucket, deren Upload so alt ist, mit oder ohne Datensatz;
- erinnert Admins, Sachbearbeiter (`teamleiter`) und den Einsatzleiter der Lage (`data.erinnertAm` verhindert Wiederholungen).

Wird ein Foto erst kurz vor Ablauf synchronisiert, kann es ohne Erinnerung gelöscht werden. Wo Push nicht geht, dient `fotosLaufenAb()` (`src/features/push/logik.ts`) für einen Hinweis in der App.

**App.** Einstellungen → „Benachrichtigungen“ (je Gerät). iPhone/iPad: nur als App vom Home-Bildschirm, ab iOS 16.4. Beim Abmelden wird das Abo des Geräts entfernt. Push-Handler: `public/sw-push.js`; er wird erst aktiv, nachdem „Neue Version verfügbar → Neu laden“ bestätigt wurde.

**Sicherheit.** `push_config` (VAPID-Schlüssel, Cron-Token) ist nur für `service_role` und den SQL-Editor lesbar. Das Token erzeugt die Migration, das VAPID-Paar die Function beim ersten Lauf – niemand muss es sehen oder kopieren. Die Function läuft ohne JWT-Prüfung und verlangt stattdessen das Cron-Token (Vergleich in konstanter Zeit). Push-Ziele sind auf bekannte Push-Dienste beschränkt, Weiterleitungen werden nicht verfolgt. Pfade aus Client-Daten werden vor dem Löschen geprüft (`<org>/<lage>/<datei>` der eigenen Organisation).

### Einrichtung durch den Administrator (Supabase-Dashboard, einmalig)
Voraussetzung: Die Migrationen `…000016_einsatzleitung.sql` und `…000017_push.sql` sind eingespielt (SQL Editor, in dieser Reihenfolge).

1. **Database → Extensions**: `pg_cron` suchen und aktivieren, dann `pg_net` aktivieren.
2. **Edge Functions → Deploy a new function → Via Editor**.
3. Name exakt `lage-aufraeumen`. Den Beispielcode in `index.ts` vollständig durch den Inhalt von `supabase/functions/lage-aufraeumen/index.ts` ersetzen → **Deploy function**.
4. In der Function unter **Details/Settings** den Schalter **„Verify JWT“** (auch „Verify JWT with legacy secret“) **ausschalten** → **Save**. Secrets müssen keine angelegt werden.
5. **SQL Editor**, ausführen:
   ```sql
   select public.push_zeitplan_einrichten();  -- Ergebnis: „Zeitplan aktiv …“
   select public.push_cron_aufruf();          -- erster Lauf, erzeugt die VAPID-Schlüssel
   ```
6. Etwa eine Minute warten, dann prüfen:
   ```sql
   select status_code, content from net._http_response order by created desc limit 1;  -- 200
   select public.push_public_key() is not null;                                        -- true
   select jobname, schedule, active from cron.job where jobname = 'bos-lage-aufraeumen';
   ```
7. In der App: neu laden, **Einstellungen → Benachrichtigungen → Aktivieren**.

Anderes Supabase-Projekt: vorher `update public.push_config set funktion_url = 'https://<ref>.supabase.co/functions/v1/lage-aufraeumen';`.
Anderer Basis-Pfad der App: Function-Secret `APP_BASIS` setzen (Standard `/BOS_Drohnen_App/`).

## Einsatzleitung (Migration `20261229000016_einsatzleitung.sql`)

Tabellen `lagen`, `lage_teams` (id = `<lageId>_<einsatzId>`), `lage_objekte`, `auftraege`, `lage_tagebuch`, `lage_medien`; Storage-Bucket `lage-medien` (privat, `<org_id>/<lage_id>/<medium_id>.jpg|png|webp`, 10 MB). Client: `src/features/einsatzleitung/`.

**Vor dem Ausrollen der App einspielen** (fehlende Tabellen werden beim Abruf übersprungen, Schreiben würde fehlschlagen).

| | admin / teamleiter | pilot | leser | Einsatzleiter der Lage (jede Rolle) |
|---|---|---|---|---|
| Lesen (eigene Org) | ja | ja | ja | ja |
| Lage anlegen | ja | – | – | – |
| Führen (Lage, Objekte, Aufträge) | ja | – | – | ja |
| Melden (Status, Position, Auftragsstatus, Befund, Tagebuch, Fotos) | ja | ja | – | ja |

- Schreiben nur in aktiver Lage; reaktivieren nur admin. Ausnahme: Tagebuch-Einträge mit Zeitpunkt vor dem Ende werden bis 24 h danach angenommen (offline erfasst).
- Lagetagebuch ist append-only (auch für service_role); der Autorenname wird vom Server gesetzt. Der Sync sendet mit `ignoreDuplicates`.
- Foto-Dateien ansehen darf nur, wer melden darf; die Metadaten sehen alle Mitglieder.
- Policies sind grob (Org + Führen/Melden), weil der Sync per Upsert schreibt; die Feinregeln stehen in `tg_lage_schutz`.

### Nachbearbeiten, Löschen, Details (Migration `20261229000018_lage_admin.sql`)

**Vor dem Ausrollen der App einspielen** (SQL Editor, nach `…000016`/`…000017`), sonst lehnt der Server die Änderungen des Administrators an beendeten Lagen ab. Ersetzt nur `tg_lage_schutz`; Tests in `supabase/tests/85_lage_admin.sql`.

- `admin` darf beendete Lagen **ohne Reaktivierung** nachbearbeiten: Lage, Objekte, Aufträge; Teams nur abmelden; Foto-Metadaten nur ändern; Tagebuch nur `system`/`eintrag` (bleibt append-only). Die App vermerkt jede Änderung als „Nachbearbeitung durch <Name>: …“.
- Löschen (`lagen.deleted`) und Wiederherstellen nur `admin`. Einsätze behalten ihre `lageId` (Anzeige „Lage gelöscht“). Die App löscht die Foto-Dateien sofort, soweit möglich; den Rest räumt `lage-aufraeumen` ab. Kind-Datensätze bleiben am Server erhalten.
- `lagen.data.details` (Einsatzart aus fester Liste, `alarmZeit`, `alarmQuelle`, `leitungFeuerwehr`, `kontakt` je 200, `beschreibung`/`bemerkungen` je 2000 Zeichen (seit `…000019` `bemerkungen` 10000); keine weiteren Felder).
- Einsatzleiter wird aus den Piloten gewählt (`einsatzleiter.pilotId`, Name „Dienstgrad Vorname Nachname“). `userId` (= Rechte) gibt es nur, wenn ein Zugang mit dem Piloten verknüpft ist (`mitglieder.pilot_id`). Zusätzlich wählbar: Zugänge ohne (aktives) Pilotprofil, z. B. externe Gäste mit Rolle `leser` (`userId`, `extern`, Name = Anzeigename).

### Formatierbare Bemerkung (Migration `20261229000019_lage_details_text.sql`)

**Vor dem Ausrollen der App einspielen** (SQL Editor, nach `…000018`), sonst lehnt der Server Bemerkungen über 2000 Zeichen ab. Ersetzt nur `tg_lage_schutz`; einzige Änderung: `details.bemerkungen` bis 10000 Zeichen.

- Entscheidung: kein neues Feld. `details.bemerkungen` bleibt Klartext mit kleinem Markdown-Subset (`**fett**`, `*kursiv*`, `__unterstrichen__`, `#`/`##`, `- `, `1. `, `---`); vorhandene Texte brauchen keine Migration, und ältere App-Stände (die unbekannte Felder beim Speichern verwerfen würden) verlieren nichts – sie zeigen nur die Zeichen roh an.
- Es wird nie HTML gespeichert oder erzeugt: `bemerkung.ts` liefert einen Baum, `Formatiert.tsx` stellt ihn als React-Elemente dar. Keine Links.
- Koordinaten von Punkten (`koordinaten.ts`) sind reine Client-Eingabe, ohne Serveränderung.

### Symbole, externe Teams, Teamposition (Migration `20261229000020_lage_symbole_extern.sql`)

**Vor dem Ausrollen der App einspielen** (SQL Editor, nach `…000019`), sonst lehnt der Server externe Teams und Aufträge an sie ab. Tests in `supabase/tests/86_lage_extern.sql`.

- `lage_objekte.data.symbol`: nur Schlüssel aus `symbole.ts` (Server-Whitelist).
- Externe Drohnenteams ohne App: `lage_teams` mit `extern: true`, ohne `einsatzId`, id `<lageId>_ext_<uuid>`; `teamName` (100), `organisation`, `drohne`, `pilot`, `kontakt` (je 200). Anlegen/Ändern nur Einsatzleitung. `auftraege.data.einsatzId` trägt dann diese id. Keine Flugbuch-Einträge.
- `position.quelle` `gps`|`manuell` (fehlt = GPS). Die Position ändern nur Einsatzleitung und Mitglieder des Teams (`einsatz_ist_eigen`). Automatisches Senden überschreibt eine manuelle Position.
- App-Stände vor dieser Version können externe Teams nicht richtig anzeigen (alle fallen zu einem Eintrag zusammen).

## Wetter in der Lageansicht (Open-Meteo)

Kein Backend, kein API-Key: der Browser fragt direkt `https://api.open-meteo.com/v1/forecast` ab (CSP `connect-src` in `vite.config.ts`). Code: `src/features/einsatzleitung/wetter.ts`, `wetterHook.ts`, `WetterChip.tsx`. Nur bei aktiver Lage.

- Ort: Lage-Mittelpunkt, sonst Mittel der Teampositionen, sonst Mittel der Lageobjekte, sonst Geräte-Standort – Letzterer nur nach Klick auf „Standort verwenden“, nie automatisch.
- Datenschutz: übertragen werden nur die auf 2 Nachkommastellen (~1 km) gerundeten Koordinaten und die Parameterliste, ohne Referrer und Cookies. Open-Meteo sieht wie jeder Webdienst die IP-Adresse.
- Cache nur im Speicher (10 min je Koordinate), Aktualisierung nur bei sichtbarer Seite, Timeout 8 s; Antworten werden auf Typ und Wertebereich geprüft.
- Ampel: Wind ≥ 10 m/s oder Böen ≥ 12 m/s = Warnung; Böen ≥ 15 m/s oder Gewitter = kritisch. Maßgeblich bleiben die Herstellerlimits der Drohne.
- Quellenangabe (CC BY 4.0) steht im Wetter-Dialog. Die freie API ist laut Anbieter nur für nicht-kommerzielle Nutzung mit begrenztem Kontingent gedacht.
