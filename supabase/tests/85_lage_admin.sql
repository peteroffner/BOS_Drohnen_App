-- Einsatzleitung: Nachbearbeitung/Löschen (admin), Einsatzdetails, Einsatzleiter-Pilot.
-- Läuft nach 80_einsatzleitung.sql (a1 = admin, tl = teamleiter, p1 = pilot, x1 = leser).
reset role;
select tests.org('a1') as org \gset
select tests.org('tb') as org_b \gset
select tests.als('a1');
select public.mitglied_rolle_aendern(tests.uid('tl'), 'teamleiter');
select public.mitglied_rolle_aendern(tests.uid('p1'), 'pilot');
select public.mitglied_rolle_aendern(tests.uid('p2'), 'leser');
select public.mitglied_rolle_aendern(tests.uid('x1'), 'leser');
reset role;

create function tests.setze(p_lage text, p_patch jsonb) returns text language sql immutable as $$
  select format('update public.lagen set data = data || %L::jsonb where id = %L', p_patch, p_lage)
$$;
grant execute on function tests.setze(text, jsonb) to authenticated;

\set L5 '85000000-0000-4000-8000-000000000001'
\set L6 '85000000-0000-4000-8000-000000000002'
\set E1 '80000000-0000-4000-8000-0000000000e1'
\set O1 '85000000-0000-4000-8000-0000000000a1'
\set A1 '85000000-0000-4000-8000-0000000000b1'
\set M1 '85000000-0000-4000-8000-0000000000d1'
\set P1 '85000000-0000-4000-8000-0000000000f1'
select tests.uid('p2') as el \gset
select tests.uid('p1') as pil \gset
select tests.uid('a1') as adm \gset
select tests.uid('tl') as tlu \gset
select to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as ende \gset
insert into public.piloten (id, org_id, data) values (:'P1', :'org', jsonb_build_object('id', :'P1', 'orgId', :'org', 'vorname', 'Erika', 'nachname', 'Muster'));

-- ------------------------------------------------------------ Einsatzdetails, pilotId
select tests.als('tl');
select tests.ok(tests.zeilen(tests.upsert('lagen', tests.lage(:'L5', :'org', :'el'))) = 1, 'Lage für Nachbearbeitung angelegt');
select tests.ok(tests.zeilen(tests.setze(:'L5', jsonb_build_object('details', jsonb_build_object('einsatzart', 'Brand', 'alarmZeit', :'ende',
  'alarmQuelle', 'LWZ', 'leitungFeuerwehr', 'HBI Huber', 'kontakt', 'TMO 1', 'beschreibung', repeat('x', 2000), 'bemerkungen', 'ok')))) = 1, 'Einsatzdetails gespeichert');
select tests.fehler(tests.setze(:'L5', jsonb_build_object('details', jsonb_build_object('beschreibung', repeat('x', 2001)))), '23514', 'Beschreibung über 2000 abgelehnt');
-- Migration …000019: formatierbare Bemerkung bis 10000 Zeichen, sonst unverändert
select tests.ok(tests.zeilen(tests.setze(:'L5', jsonb_build_object('details', jsonb_build_object('bemerkungen', repeat('ä', 10000))))) = 1, 'Bemerkung mit 10000 Zeichen gespeichert');
select tests.fehler(tests.setze(:'L5', jsonb_build_object('details', jsonb_build_object('bemerkungen', repeat('x', 10001)))), '23514', 'Bemerkung über 10000 abgelehnt');
select tests.fehler(tests.setze(:'L5', '{"details":{"bemerkungFormatiert":"x"}}'), '23514', 'weiteres unbekanntes Feld abgelehnt');
select tests.fehler(tests.setze(:'L5', jsonb_build_object('details', jsonb_build_object('kontakt', repeat('x', 201)))), '23514', 'Kontakt über 200 abgelehnt');
select tests.fehler(tests.setze(:'L5', '{"details":{"bemerkungen":5}}'), '23514', 'Zahl statt Text abgelehnt');
select tests.fehler(tests.setze(:'L5', '{"details":{"einsatzart":"Party"}}'), '23514', 'unbekannte Einsatzart abgelehnt');
select tests.fehler(tests.setze(:'L5', '{"details":{"alarmZeit":"gestern früh"}}'), '23514', 'ungültige Alarmzeit abgelehnt');
select tests.fehler(tests.setze(:'L5', '{"details":{"fremd":"x"}}'), '23514', 'unbekanntes Feld abgelehnt');
select tests.fehler(tests.setze(:'L5', '{"details":"x"}'), '23514', 'details muss Objekt sein');
select tests.ok(tests.zeilen(tests.setze(:'L5', jsonb_build_object('einsatzleiter', jsonb_build_object('pilotId', :'P1', 'name', 'HBM Erika Muster', 'userId', :'el')))) = 1, 'Einsatzleiter mit pilotId');
select tests.fehler(tests.setze(:'L5', jsonb_build_object('einsatzleiter', jsonb_build_object('pilotId', :'M1', 'name', 'x'))), '42501', 'unbekannter Pilot abgelehnt');

-- externer Gast: Zugang (leser) ohne Pilotprofil, userId ohne pilotId
select tests.ok((select rolle = 'leser' and pilot_id is null from public.mitglieder where user_id = tests.uid('x1')), 'x1 ist leser ohne Pilotprofil');
select tests.ok(tests.zeilen(tests.setze(:'L5', jsonb_build_object('einsatzleiter', jsonb_build_object('userId', tests.uid('x1'), 'name', 'Gast', 'extern', true)))) = 1, 'Gast ohne Pilotprofil als Einsatzleiter');
select tests.als('x1');
select tests.ok(public.lage_darf_fuehren(:'L5'), 'Gast-Einsatzleiter darf führen');
select tests.als('tl');
select tests.ok(tests.zeilen(tests.setze(:'L5', jsonb_build_object('einsatzleiter', jsonb_build_object('userId', :'el', 'name', 'EL')))) = 1, 'zurück an p2');

-- ------------------------------------------------------------ Einsatzleiter-Wechsel
select tests.als('p1');
select tests.ok(tests.zeilen(tests.setze(:'L5', jsonb_build_object('einsatzleiter', jsonb_build_object('userId', :'pil', 'name', 'Ich')))) = 0, 'pilot kann Einsatzleiter nicht wechseln');
select tests.als('p2');
select tests.ok(tests.zeilen(tests.setze(:'L5', jsonb_build_object('einsatzleiter', jsonb_build_object('userId', :'el', 'name', 'Neu')))) = 1, 'Einsatzleiter selbst darf ändern');

-- ------------------------------------------------------------ Inhalte vor dem Ende
select tests.als('tl');
select tests.ok(tests.zeilen(tests.upsert('lage_objekte', tests.objekt(:'O1', :'org', :'L5'))) = 1, 'Objekt angelegt');
select tests.ok(tests.zeilen(tests.upsert('auftraege', tests.auftrag(:'A1', :'org', :'L5'))) = 1, 'Auftrag angelegt');
select tests.ok(tests.zeilen(tests.upsert('lage_teams', tests.kind(:'L5' || '_' || :'E1', :'org', :'L5', jsonb_build_object('einsatzId', :'E1', 'status', 'bereit')))) = 1, 'Team angemeldet');
select tests.ok(tests.zeilen(tests.upsert('lage_medien', tests.kind(:'M1', :'org', :'L5', jsonb_build_object('pfad', :'org' || '/' || :'L5' || '/' || :'M1' || '.jpg',
  'mime', 'image/jpeg', 'groesse', 10, 'erstelltAm', :'ende', 'loeschenAb', :'ende')))) = 1, 'Foto-Metadaten angelegt');
select tests.fehler(format($$update public.lagen set deleted = true where id = %L$$, :'L5'), '42501', 'teamleiter kann nicht löschen (aktiv)');
select tests.ok(tests.zeilen(tests.setze(:'L5', jsonb_build_object('status', 'beendet', 'ende', :'ende'))) = 1, 'beendet');

-- ------------------------------------------------------------ Nicht-Admin: beendete Lage gesperrt
select tests.fehler(tests.setze(:'L5', '{"name":"Hack"}'), '42501', 'teamleiter kann beendete Lage nicht ändern');
select tests.fehler(format($$update public.lagen set deleted = true where id = %L$$, :'L5'), '42501', 'teamleiter kann beendete Lage nicht löschen');
select tests.fehler(format($$update public.lage_objekte set data = data || '{"name":"Hack"}' where id = %L$$, :'O1'), '42501', 'teamleiter: Objekt gesperrt');
select tests.fehler(format($$update public.auftraege set data = data || '{"prioritaet":"hoch"}' where id = %L$$, :'A1'), '42501', 'teamleiter: Auftrag gesperrt');
select tests.fehler(tests.ins('lage_tagebuch', tests.tb_eintrag('85000000-0000-4000-8000-0000000000c1', :'org', :'L5', :'tlu', jsonb_build_object('art', 'system',
  'zeit', to_char((now() + interval '2 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))), '42501', 'teamleiter: kein Tagebuch nach Ende');
select tests.als('p2');
select tests.fehler(tests.setze(:'L5', '{"ort":"Hack"}'), '42501', 'Einsatzleiter kann beendete Lage nicht ändern');
select tests.als('p1');
select tests.fehler(format($$update public.lage_teams set data = data || '{"status":"abgemeldet"}' where data->>'lageId' = %L$$, :'L5'), '42501', 'pilot: auch Abmelden nach Ende gesperrt');

-- ------------------------------------------------------------ Admin: Nachbearbeitung
select tests.als('a1');
select tests.ok(tests.zeilen(tests.setze(:'L5', '{"name":"Korrigiert","details":{"bemerkungen":"Nachtrag"}}')) = 1, 'admin ändert beendete Lage (ohne Reaktivierung)');
select tests.fehler(tests.setze(:'L5', '{"name":""}'), '23514', 'admin: Prüfungen gelten weiter');
select tests.ok(tests.zeilen(format($$update public.lage_objekte set data = data || '{"name":"Neu"}' where id = %L$$, :'O1')) = 1, 'admin ändert Objekt');
select tests.ok(tests.zeilen(tests.upsert('lage_objekte', tests.objekt('85000000-0000-4000-8000-0000000000a2', :'org', :'L5'))) = 1, 'admin ergänzt Objekt');
select tests.ok(tests.zeilen(format($$update public.auftraege set data = data || '{"prioritaet":"hoch"}' where id = %L$$, :'A1')) = 1, 'admin ändert Auftrag');
select tests.fehler(format($$update public.lage_teams set data = data || '{"status":"pause"}' where data->>'lageId' = %L$$, :'L5'), '42501', 'admin: Teamstatus nach Ende gesperrt');
select tests.ok(tests.zeilen(format($$update public.lage_teams set data = data || '{"status":"abgemeldet"}' where data->>'lageId' = %L$$, :'L5')) = 1, 'admin meldet Team ab');
select tests.fehler(tests.ins('lage_medien', tests.kind('85000000-0000-4000-8000-0000000000d2', :'org', :'L5')), '42501', 'admin: kein neues Foto nach Ende');
-- Ende in die Vergangenheit, damit die Einträge NICHT unter die 24-h-Nachreichregel fallen
select tests.als('a1');
select tests.ok(tests.zeilen(tests.setze(:'L5', '{"ende":"2026-01-01T00:00:00Z"}')) = 1, 'admin korrigiert das Ende');
select tests.ok(tests.zeilen(tests.ins('lage_tagebuch', tests.tb_eintrag('85000000-0000-4000-8000-0000000000c2', :'org', :'L5', :'adm', '{"art":"system"}'))) = 1, 'admin: Tagebuch system');
select tests.ok(tests.zeilen(tests.ins('lage_tagebuch', tests.tb_eintrag('85000000-0000-4000-8000-0000000000c3', :'org', :'L5', :'adm'))) = 1, 'admin: Tagebuch eintrag');
select tests.fehler(tests.ins('lage_tagebuch', tests.tb_eintrag('85000000-0000-4000-8000-0000000000c4', :'org', :'L5', :'adm', '{"art":"status"}')), '42501', 'admin: keine Statusmeldung nach Ende');
select tests.fehler(format($$update public.lage_tagebuch set data = data || '{"text":"Hack"}' where data->>'lageId' = %L$$, :'L5'), '42501', 'Tagebuch bleibt append-only');

-- ------------------------------------------------------------ Löschen / Wiederherstellen
select tests.als('a1');
select tests.ok(tests.zeilen(format($$update public.lagen set deleted = true where id = %L$$, :'L5')) = 1, 'admin löscht die Lage');
select tests.ok(tests.zeilen(tests.ins('lage_tagebuch', tests.tb_eintrag('85000000-0000-4000-8000-0000000000c5', :'org', :'L5', :'adm', '{"art":"system"}'))) = 1, 'Löschvermerk nach dem Löschen');
select tests.ok(tests.zeilen(format($$update public.lage_medien set deleted = true where id = %L$$, :'M1')) = 1, 'Foto-Metadaten nach dem Löschen entfernen');
select tests.als('tl');
select tests.fehler(format($$update public.lagen set deleted = false where id = %L$$, :'L5'), '42501', 'teamleiter kann nicht wiederherstellen');
select tests.fehler(tests.ins('lage_objekte', tests.objekt('85000000-0000-4000-8000-0000000000a3', :'org', :'L5')), '42501', 'gelöschte Lage: kein Objekt');
select tests.als('a1');
select tests.ok(tests.zeilen(format($$update public.lagen set deleted = false where id = %L$$, :'L5')) = 1, 'admin stellt wieder her');

-- aktive Lage direkt löschen
select tests.als('tl');
select tests.ok(tests.zeilen(tests.upsert('lagen', tests.lage(:'L6', :'org', :'el'))) = 1, 'zweite Lage');
select tests.als('a1');
select tests.ok(tests.zeilen(format($$update public.lagen set deleted = true where id = %L$$, :'L6')) = 1, 'admin löscht aktive Lage');
select tests.als('p1');
select tests.fehler(tests.ins('lage_tagebuch', tests.tb_eintrag('85000000-0000-4000-8000-0000000000c6', :'org', :'L6', :'pil')), '42501', 'gelöschte Lage: kein Tagebuch für pilot');

reset role;
select 'LAGE-ADMIN-TESTS BESTANDEN: ' || current_setting('tests.anzahl');
