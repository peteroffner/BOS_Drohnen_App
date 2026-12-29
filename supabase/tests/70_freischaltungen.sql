-- Freischaltungen: Module/Funktionen pro Benutzer entziehen (Rolle = Obergrenze).
reset role;
select tests.org('a1') as org \gset
select tests.als('a1');
select public.mitglied_rolle_aendern(tests.uid('tl'), 'teamleiter');
select public.mitglied_rolle_aendern(tests.uid('p1'), 'pilot');
select public.mitglied_rolle_aendern(tests.uid('x1'), 'leser');
reset role;
-- Ausgangsdaten (als Superuser)
insert into public.einsaetze (id, org_id, data) values ('70000000-0000-4000-8000-000000000001', :'org',
  tests.einsatz('70000000-0000-4000-8000-000000000001', :'org'));

-- Vorbedingungen: Spalte nicht per UPDATE, RPC nur für angemeldete Benutzer
select tests.ok(not has_column_privilege('authenticated', 'public.mitglieder', 'entzogen', 'update'), 'authenticated hat kein UPDATE auf mitglieder.entzogen');
select tests.ok(not has_column_privilege('anon', 'public.mitglieder', 'entzogen', 'update'), 'anon hat kein UPDATE auf mitglieder.entzogen');
select tests.ok(not has_function_privilege('anon', 'public.mitglied_entzogen_setzen(uuid,text[])', 'execute'), 'anon: kein Zugriff auf RPC mitglied_entzogen_setzen');
select tests.ok(not has_function_privilege('anon', 'public.modul_entzogen(text)', 'execute'), 'anon: kein Zugriff auf modul_entzogen');
select tests.ok(has_function_privilege('authenticated', 'public.mitglied_entzogen_setzen(uuid,text[])', 'execute'), 'authenticated darf RPC aufrufen (Prüfung in der Funktion)');

-- anon kann die RPC nicht ausführen
set role anon;
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['modul.einsaetze'])$$, tests.uid('tl')), '42501', 'anon: RPC abgelehnt');
reset role;

-- Nicht-Admins können nichts setzen
select tests.als('tl');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['modul.karte'])$$, tests.uid('p1')), '42501', 'teamleiter kann Freischaltungen nicht setzen');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array[]::text[])$$, tests.uid('tl')), '42501', 'teamleiter kann sich selbst nicht freischalten');
select tests.als('p1');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array[]::text[])$$, tests.uid('p1')), '42501', 'pilot kann sich selbst nicht freischalten');

-- Direktes UPDATE der Spalte: abgelehnt (Benutzer selbst, Teamleiter, sogar Admin)
select tests.als('tl');
select tests.fehler(format($$update public.mitglieder set entzogen = '{}' where user_id = %L$$, tests.uid('tl')), '42501', 'teamleiter: direktes UPDATE der eigenen Spalte entzogen abgelehnt');
select tests.fehler(format($$update public.mitglieder set entzogen = '{modul.karte}' where user_id = %L$$, tests.uid('p1')), '42501', 'teamleiter: direktes UPDATE fremder Spalte abgelehnt');
select tests.als('a1');
select tests.fehler(format($$update public.mitglieder set entzogen = '{modul.karte}' where user_id = %L$$, tests.uid('tl')), '42501', 'admin: direktes UPDATE der Spalte abgelehnt (nur über RPC)');
select tests.fehler(format($$insert into public.mitglieder (org_id, user_id, rolle, entzogen) values (%L, gen_random_uuid(), 'pilot', '{}')$$, :'org'), '42501', 'kein direktes INSERT in mitglieder');

-- Admin der fremden Org / Zielbenutzer Admin / ungültige Schlüssel
select tests.als('tb');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['modul.karte'])$$, tests.uid('tl')), '42501', 'Admin einer fremden Org kann nicht setzen');
select tests.als('a1');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['modul.karte'])$$, tests.uid('a1')), '42501', 'Zielbenutzer Admin abgelehnt');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['modul.karte'])$$, gen_random_uuid()), '42501', 'unbekannter Benutzer abgelehnt');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['Modul.Karte'])$$, tests.uid('tl')), '22023', 'Großbuchstaben abgelehnt');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['modul.'])$$, tests.uid('tl')), '22023', 'Schlüssel ohne Name nach dem Punkt abgelehnt');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['.karte'])$$, tests.uid('tl')), '22023', 'Schlüssel ohne Bereich abgelehnt');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['', 'a b'])$$, tests.uid('tl')), '22023', 'leerer Schlüssel / Leerzeichen abgelehnt');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['a.b-c'])$$, tests.uid('tl')), '22023', 'Sonderzeichen abgelehnt');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['modul.karte''; drop table x; --'])$$, tests.uid('tl')), '22023', 'SQL-Injektion im Schlüssel abgelehnt');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['modul.karte', null])$$, tests.uid('tl')), '22023', 'NULL-Eintrag abgelehnt');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, array['a.b.c'])$$, tests.uid('tl')), '22023', 'zu viele Punkte abgelehnt');
select tests.fehler(format($$select public.mitglied_entzogen_setzen(%L, (select array_agg('modul.m' || translate(i::text, '0123456789', 'abcdefghij')) from generate_series(1, 101) i))$$, tests.uid('tl')), '22023', 'mehr als 100 Einträge abgelehnt');

-- Setzen, Deduplizieren, Sortieren, Entfernen
select public.mitglied_entzogen_setzen(tests.uid('tl'), array['modul.karte', 'modul.karte', 'einsatz.anlegen']);
select tests.ok((select entzogen = array['einsatz.anlegen', 'modul.karte'] from public.mitglieder where user_id = tests.uid('tl')), 'Admin setzt Freischaltungen (dedupliziert, sortiert)');
select tests.ok(public.modul_entzogen('modul.karte') is false, 'modul_entzogen: Admin nie eingeschränkt');
select public.mitglied_entzogen_setzen(tests.uid('tl'), '{}');
select tests.ok((select entzogen = '{}' from public.mitglieder where user_id = tests.uid('tl')), 'Admin entfernt Freischaltungen');
select public.mitglied_entzogen_setzen(tests.uid('tl'), null);
select tests.ok((select entzogen = '{}' from public.mitglieder where user_id = tests.uid('tl')), 'NULL wird zur leeren Liste');

select public.mitglied_entzogen_setzen(tests.uid('tl'), array['export']);
select tests.ok((select entzogen = array['export'] from public.mitglieder where user_id = tests.uid('tl')), 'Schlüssel ohne Punkt (export) erlaubt');
select public.mitglied_entzogen_setzen(tests.uid('tl'), '{}');

-- Modul Einsätze entzogen: Schreiben gesperrt, Lesen erlaubt
select public.mitglied_entzogen_setzen(tests.uid('tl'), array['modul.einsaetze']);
select tests.als('tl');
select tests.ok(public.modul_entzogen('modul.einsaetze'), 'modul_entzogen: true für gesperrtes Modul');
select tests.ok(not public.modul_entzogen('modul.geraete'), 'modul_entzogen: false für freies Modul');
select tests.ok((select count(*) from public.einsaetze) >= 1, 'Lesen bleibt bei gesperrtem Modul erlaubt');
select tests.fehler(format($$insert into public.einsaetze (id, org_id, data) values ('70000000-0000-4000-8000-000000000002', %L, tests.einsatz('70000000-0000-4000-8000-000000000002', %L))$$, :'org', :'org'),
  '42501', 'gesperrtes Modul: INSERT einsaetze abgelehnt');
select tests.fehler($$update public.einsaetze set data = data || '{"ort":"x"}' where id = '70000000-0000-4000-8000-000000000001'$$,
  '42501', 'gesperrtes Modul: UPDATE einsaetze abgelehnt');
select tests.fehler($$update public.einsaetze set deleted = true where id = '70000000-0000-4000-8000-000000000001'$$,
  '42501', 'gesperrtes Modul: Löschen (Grabstein) abgelehnt');
select tests.fehler(format($$insert into public.einsaetze (id, org_id, data) values ('70000000-0000-4000-8000-000000000001', %L, tests.einsatz('70000000-0000-4000-8000-000000000001', %L)) on conflict (id) do update set data = excluded.data$$, :'org', :'org'),
  '42501', 'gesperrtes Modul: Upsert abgelehnt');
-- andere Module unberührt
select tests.ok(tests.zeilen(format($$insert into public.geraete (id, org_id, data) values ('70000000-0000-4000-8000-000000000010', %L, tests.dok('70000000-0000-4000-8000-000000000010', %L, '{"name":"Mavic"}'))$$, :'org', :'org')) = 1,
  'anderes Modul (Geräte) weiter schreibbar');

-- Nach der Freigabe wieder erlaubt
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), '{}');
select tests.als('tl');
select tests.ok(tests.zeilen(format($$insert into public.einsaetze (id, org_id, data) values ('70000000-0000-4000-8000-000000000002', %L, tests.einsatz('70000000-0000-4000-8000-000000000002', %L))$$, :'org', :'org')) = 1,
  'nach Freigabe: INSERT einsaetze erlaubt');
select tests.ok(tests.zeilen($$update public.einsaetze set data = data || '{"ort":"x"}' where id = '70000000-0000-4000-8000-000000000001'$$) = 1,
  'nach Freigabe: UPDATE einsaetze erlaubt');

-- Funktion einsatz.anlegen entzogen: Neuanlage gesperrt, Bearbeiten vorhandener Einsätze erlaubt (auch per Upsert)
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), array['einsatz.anlegen']);
select tests.als('tl');
select tests.fehler(format($$insert into public.einsaetze (id, org_id, data) values ('70000000-0000-4000-8000-000000000003', %L, tests.einsatz('70000000-0000-4000-8000-000000000003', %L))$$, :'org', :'org'),
  '42501', 'Funktion einsatz.anlegen entzogen: Neuanlage abgelehnt');
select tests.ok(tests.zeilen($$update public.einsaetze set data = data || '{"ort":"y"}' where id = '70000000-0000-4000-8000-000000000002'$$) = 1,
  'Funktion einsatz.anlegen entzogen: Bearbeiten vorhandener Einsätze erlaubt');
select tests.ok(tests.zeilen(format($$insert into public.einsaetze (id, org_id, data) values ('70000000-0000-4000-8000-000000000002', %L, tests.einsatz('70000000-0000-4000-8000-000000000002', %L, '{"ort":"z"}')) on conflict (id) do update set data = excluded.data$$, :'org', :'org')) = 1,
  'Funktion einsatz.anlegen entzogen: Upsert auf vorhandenen Einsatz erlaubt');

-- Kalender: Termine / Funktion termin.verwalten
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), array['termin.verwalten']);
select tests.als('tl');
select tests.fehler(format($$insert into public.termine (id, org_id, data) values ('70000000-0000-4000-8000-000000000020', %L, tests.dok('70000000-0000-4000-8000-000000000020', %L, '{"titel":"Übung","art":"uebung","ganztaegig":true}'))$$, :'org', :'org'),
  '42501', 'Funktion termin.verwalten entzogen: Termin anlegen abgelehnt');
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), array['modul.kalender']);
select tests.als('tl');
select tests.fehler(format($$insert into public.termine (id, org_id, data) values ('70000000-0000-4000-8000-000000000020', %L, tests.dok('70000000-0000-4000-8000-000000000020', %L, '{"titel":"Übung","art":"uebung","ganztaegig":true}'))$$, :'org', :'org'),
  '42501', 'Modul Kalender entzogen: Termin anlegen abgelehnt');
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), '{}');
select tests.als('tl');
select tests.ok(tests.zeilen(format($$insert into public.termine (id, org_id, data) values ('70000000-0000-4000-8000-000000000020', %L, tests.dok('70000000-0000-4000-8000-000000000020', %L, '{"titel":"Übung","art":"uebung","ganztaegig":true}'))$$, :'org', :'org')) = 1,
  'nach Freigabe: Termin anlegen erlaubt');

-- Piloten: Modul gesperrt (fremder Datensatz), Funktion pilot.verwalten
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), array['pilot.verwalten']);
select tests.als('tl');
select tests.fehler(format($$insert into public.piloten (id, org_id, data) values ('70000000-0000-4000-8000-000000000030', %L, tests.pilot('70000000-0000-4000-8000-000000000030', %L))$$, :'org', :'org'),
  '42501', 'Funktion pilot.verwalten entzogen: Pilot anlegen abgelehnt');
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), array['modul.piloten']);
select tests.als('tl');
select tests.fehler(format($$insert into public.piloten (id, org_id, data) values ('70000000-0000-4000-8000-000000000030', %L, tests.pilot('70000000-0000-4000-8000-000000000030', %L))$$, :'org', :'org'),
  '42501', 'Modul Piloten entzogen: Pilot anlegen abgelehnt');
select tests.ok((select count(*) from public.piloten) >= 1, 'Modul Piloten entzogen: Lesen weiterhin erlaubt');

-- Pilot-Rolle: eigene Stammdaten entzogen
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), '{}');
select public.mitglied_entzogen_setzen(tests.uid('p1'), array['pilot.eigene_stammdaten']);
select tests.als('p1');
select tests.fehler(format($$update public.piloten set data = data || '{"telefon":"1"}' where id = public.mein_pilot()$$),
  '42501', 'pilot.eigene_stammdaten entzogen: eigenen Pilot ändern abgelehnt');
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('p1'), '{}');
select tests.als('p1');
select tests.ok(tests.zeilen($$update public.piloten set data = data || '{"telefon":"1"}' where id = public.mein_pilot()$$) = 1,
  'nach Freigabe: eigenen Pilot ändern erlaubt');

-- Hochstufen zum Admin leert die Liste
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('x1'), array['modul.karte', 'modul.flugbuch']);
select public.mitglied_rolle_aendern(tests.uid('x1'), 'admin');
select tests.ok((select entzogen = '{}' from public.mitglieder where user_id = tests.uid('x1')), 'Hochstufen zum Admin leert die Freischaltungen');
select public.mitglied_rolle_aendern(tests.uid('x1'), 'leser');

-- Aufräumen
select public.mitglied_entzogen_setzen(tests.uid('tl'), '{}');
select public.mitglied_entzogen_setzen(tests.uid('x1'), '{}');
reset role;
select 'FREISCHALTUNGEN-TESTS BESTANDEN: ' || current_setting('tests.anzahl');
