-- Administrator bearbeitet abgeschlossene Einsätze (nur mit Kommentar im Änderungsprotokoll).
-- Läuft nach 10_rls_tests.sql in derselben Datenbank (Benutzer a1/tl = admin, p2, p1 …).
\set E1 '30000000-0000-4000-8000-000000000001'
\set E2 '30000000-0000-4000-8000-000000000002'

-- Hilfsfunktion: Änderungsprotokoll-Eintrag eines Benutzers (zeit relativ zu jetzt)
create function tests.eintrag(p_id text, p_user text, p_vor interval, p_kommentar text) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', p_id, 'zeit', to_char((now() - p_vor) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'autor', 'Test', 'userId', tests.uid(p_user)::text, 'kommentar', p_kommentar)
$$;
grant execute on function tests.eintrag(text, text, interval, text) to authenticated;

-- Rollen für diesen Test festlegen: a1, tl = admin; p2 = teamleiter; p1 = pilot
select tests.als('a1');
select public.mitglied_rolle_aendern(tests.uid('tl'), 'admin');
select public.mitglied_rolle_aendern(tests.uid('p2'), 'teamleiter');
select public.mitglied_rolle_aendern(tests.uid('p1'), 'pilot');
select tests.org('a1') as org \gset

-- abgeschlossener, unterschriebener Einsatz mit einem Nachtrag
insert into public.einsaetze (id, org_id, data) values
  (:'E1', :'org', tests.einsatz(:'E1', :'org', jsonb_build_object(
     'status', 'abgeschlossen', 'abgeschlossenAm', '2026-11-12T12:00:00Z', 'grund', 'Original',
     'unterschriften', '[{"rolle":"pilot","name":"Paula","dataUrl":"data:x","zeit":"2026-11-12T12:00:00Z"}]'::jsonb,
     'nachtraege', '[{"zeit":"2026-11-13T08:00:00Z","autor":"TL","text":"Akku getauscht"}]'::jsonb,
     'rollen', jsonb_build_object('pilot', jsonb_build_object('pilotId', '10000000-0000-4000-8000-000000000001', 'name', 'Paula')))));
select tests.als('a1');
select tests.ok((select data->>'status' = 'abgeschlossen' from public.einsaetze where id = :'E1'), 'Testeinsatz abgeschlossen');

-- 1. admin ohne Kommentar -> abgelehnt
select tests.fehler($$update public.einsaetze set data = data || '{"grund":"ohne Kommentar"}' where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin ohne Kommentar: Änderung am abgeschlossenen Einsatz abgelehnt');
-- zu kurzer Kommentar
select tests.fehler($$update public.einsaetze set data = data || jsonb_build_object('grund', 'kurz', 'aenderungen', jsonb_build_array(tests.eintrag('a1', 'a1', interval '1 minute', 'zu kurz')))
                      where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin: Kommentar unter 10 Zeichen abgelehnt');

-- 2. admin mit frischem eigenem Kommentar -> ok
select tests.ok(tests.zeilen($$update public.einsaetze set data = data || jsonb_build_object('grund', 'Korrigiert',
                      'aenderungen', jsonb_build_array(tests.eintrag('a1', 'a1', interval '1 minute', 'Grund korrigiert, Tippfehler')))
                      where id = '30000000-0000-4000-8000-000000000001'$$) = 1,
                'admin mit eigenem frischem Kommentar ändert abgeschlossenen Einsatz');
select tests.ok((select data->>'grund' = 'Korrigiert' and data->>'status' = 'abgeschlossen' from public.einsaetze where id = :'E1'), 'Änderung gespeichert, Status bleibt abgeschlossen');
-- weitere Änderung in derselben Sitzung (Eintrag besteht bereits)
select tests.ok(tests.zeilen($$update public.einsaetze set data = data || '{"gemeinde":"Musterdorf"}' where id = '30000000-0000-4000-8000-000000000001'$$) = 1,
                'admin: weitere Änderung mit bestehendem frischem Eintrag');
select tests.ok(tests.zeilen($$update public.einsaetze set data = jsonb_set(data, '{aenderungen}', (data->'aenderungen') || jsonb_build_array(tests.eintrag('a2', 'a1', interval '0', 'zweiter Eintrag zum Protokoll')))
                      where id = '30000000-0000-4000-8000-000000000001'$$) = 1,
                'admin: weiterer Protokolleintrag anhängen');
select tests.ok(tests.zeilen($$update public.einsaetze set data = jsonb_set(data, '{nachtraege}', (data->'nachtraege') || '[{"zeit":"2026-11-14T08:00:00Z","autor":"A","text":"Nachtrag"}]') where id = '30000000-0000-4000-8000-000000000001'$$) = 1,
                'admin: Nachtrag weiterhin anhängbar');

-- 3. alter Eintrag verändert / entfernt -> abgelehnt
select tests.fehler($$update public.einsaetze set data = jsonb_set(data, '{aenderungen,0,kommentar}', '"nachträglich umgeschrieben!"') where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin: bestehender Protokolleintrag unveränderlich');
select tests.fehler($$update public.einsaetze set data = jsonb_set(data, '{aenderungen}', (data->'aenderungen') - 0) where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin: Protokolleintrag entfernen abgelehnt');
select tests.fehler($$update public.einsaetze set data = data || '{"aenderungen":[]}' where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin: Protokoll leeren abgelehnt');
select tests.fehler($$update public.einsaetze set data = jsonb_set(data, '{nachtraege,0,text}', '"anders"') where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin: bestehender Nachtrag bleibt unveränderlich');

-- 4. Unterschriften, Status, Abschlusszeit unveränderlich
select tests.fehler($$update public.einsaetze set data = jsonb_set(data, '{unterschriften,0,name}', '"Fälscher"') where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin: Unterschrift ändern abgelehnt');
select tests.fehler($$update public.einsaetze set data = data - 'unterschriften' where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin: Unterschriften entfernen abgelehnt');
select tests.fehler($$update public.einsaetze set data = data || '{"unterschrift":{"name":"X","dataUrl":"d","zeit":"2026-11-12T12:00:00Z"}}' where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin: alte Einzel-Unterschrift hinzufügen abgelehnt');
select tests.fehler($$update public.einsaetze set data = data || '{"status":"nachbereitung"}' where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin: Status zurücksetzen abgelehnt');
select tests.fehler($$update public.einsaetze set data = data || '{"abgeschlossenAm":"2026-12-01T00:00:00Z"}' where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin: Abschlusszeit ändern abgelehnt');
select tests.ok((select data->>'status' = 'abgeschlossen' and data->'unterschriften'->0->>'name' = 'Paula' from public.einsaetze where id = :'E1'), 'Status und Unterschrift unverändert');

-- 5. Kommentar eines anderen Users / zu alt
select tests.als('tl'); -- ebenfalls admin, aber der Eintrag gehört a1
select tests.fehler($$update public.einsaetze set data = data || '{"grund":"von tl"}' where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'admin: Kommentar eines anderen Benutzers genügt nicht');
select tests.ok(tests.zeilen($$update public.einsaetze set data = jsonb_set(data || '{"grund":"von tl"}', '{aenderungen}', (data->'aenderungen') || jsonb_build_array(tests.eintrag('t1', 'tl', interval '2 minutes', 'tl ändert den Grund')))
                      where id = '30000000-0000-4000-8000-000000000001'$$) = 1,
                'zweiter admin mit eigenem Kommentar ändert');

select tests.als('a1');
insert into public.einsaetze (id, org_id, data) values
  (:'E2', :'org', tests.einsatz(:'E2', :'org', jsonb_build_object('status', 'abgeschlossen', 'abgeschlossenAm', '2026-11-12T12:00:00Z',
     'aenderungen', jsonb_build_array(tests.eintrag('alt', 'a1', interval '13 hours', 'vor dreizehn Stunden geschrieben')))));
select tests.fehler($$update public.einsaetze set data = data || '{"grund":"zu spät"}' where id = '30000000-0000-4000-8000-000000000002'$$,
                    '42501', 'admin: Kommentar älter als 12 Stunden genügt nicht');
select tests.fehler($$update public.einsaetze set data = jsonb_set(data || '{"grund":"zukunft"}', '{aenderungen}', (data->'aenderungen') || jsonb_build_array(tests.eintrag('z', 'a1', interval '-1 day', 'Zeit liegt in der Zukunft')))
                      where id = '30000000-0000-4000-8000-000000000002'$$,
                    '42501', 'admin: Eintrag mit Zeit in der Zukunft genügt nicht');
select tests.ok(tests.zeilen($$update public.einsaetze set data = jsonb_set(data || '{"grund":"jetzt"}', '{aenderungen}', (data->'aenderungen') || jsonb_build_array(tests.eintrag('neu', 'a1', interval '0', 'neuer Kommentar zur Änderung')))
                      where id = '30000000-0000-4000-8000-000000000002'$$) = 1,
                'admin: neuer Eintrag neben altem erlaubt Änderung');

-- 6. teamleiter / pilot weiterhin abgelehnt – auch mit eigenem Kommentar
select tests.als('p2');
select tests.fehler($$update public.einsaetze set data = jsonb_set(data || '{"grund":"tl"}', '{aenderungen}', (data->'aenderungen') || jsonb_build_array(tests.eintrag('x', 'p2', interval '0', 'teamleiter versucht es mit Kommentar')))
                      where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'teamleiter: Änderung am abgeschlossenen Einsatz abgelehnt (auch mit Kommentar)');
select tests.fehler($$update public.einsaetze set data = data || '{"grund":"tl ohne"}' where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'teamleiter: Änderung ohne Kommentar abgelehnt');
select tests.ok(tests.zeilen($$update public.einsaetze set data = jsonb_set(data, '{nachtraege}', (data->'nachtraege') || '[{"zeit":"2026-11-15T08:00:00Z","autor":"TL","text":"Nachtrag tl"}]') where id = '30000000-0000-4000-8000-000000000001'$$) = 1,
                'teamleiter: Nachtrag weiterhin möglich');
select tests.als('p1');
select tests.fehler($$update public.einsaetze set data = jsonb_set(data || '{"grund":"pilot"}', '{aenderungen}', (data->'aenderungen') || jsonb_build_array(tests.eintrag('y', 'p1', interval '0', 'pilot versucht es mit Kommentar')))
                      where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'pilot: Änderung am abgeschlossenen Einsatz abgelehnt (auch mit Kommentar)');
select tests.fehler($$update public.einsaetze set data = data || '{"aenderungen":[]}' where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'pilot: Protokoll manipulieren abgelehnt');

-- 7. Server-Rolle ohne Anmeldung: unverändert gesperrt; Löschen durch admin wie bisher
reset role;
select set_config('request.jwt.claims', '', false);
select tests.fehler($$update public.einsaetze set data = data || '{"grund":"db"}' where id = '30000000-0000-4000-8000-000000000001'$$,
                    '42501', 'ohne Anmeldung (Server-Rolle) bleibt der abgeschlossene Einsatz gesperrt');
select tests.als('a1');
select tests.ok(tests.zeilen($$update public.einsaetze set deleted = true where id = '30000000-0000-4000-8000-000000000002'$$) = 1, 'admin löscht abgeschlossenen Einsatz weiterhin (Grabstein)');

-- 8. Wiederherstellen eines gelöschten abgeschlossenen Einsatzes: nur admin
select tests.als('p2');
select tests.fehler($$update public.einsaetze set deleted = false where id = '30000000-0000-4000-8000-000000000002'$$,
                    '42501', 'teamleiter kann gelöschten abgeschlossenen Einsatz nicht wiederherstellen');
select tests.als('a1');
select tests.ok(tests.zeilen($$update public.einsaetze set deleted = false where id = '30000000-0000-4000-8000-000000000002'$$) = 1, 'admin stellt gelöschten abgeschlossenen Einsatz wieder her');

reset role;
select 'ADMIN-BEARBEITUNG: Tests bestanden: ' || current_setting('tests.anzahl');
