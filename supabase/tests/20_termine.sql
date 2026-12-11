-- Termine: lesen alle Mitglieder, schreiben nur admin + teamleiter.
-- Läuft nach 10_rls_tests.sql (Organisation A mit a1 admin, p1, p2; tb admin einer fremden Org B).
select tests.org('a1') as org_a \gset

-- eigene fremde Organisation (b1 existiert nach 10_rls_tests.sql nicht mehr)
select tests.registrieren('tb', 'admin@ff-termine-b.at');
select tests.als('tb');
select public.organisation_anlegen('FF Termine B', 'FF', null, null) as org_b \gset

-- Rollen vorbereiten: p2 wird Sachbearbeiter Drohne (teamleiter)
select tests.als('a1');
select public.mitglied_rolle_aendern(tests.uid('p2'), 'teamleiter');

-- Pilot und Leser dürfen nicht anlegen
select tests.als('p1');
select tests.fehler(format($$insert into public.termine (id, org_id, data) values ('52000000-0000-4000-8000-000000000001', %L, tests.dok('52000000-0000-4000-8000-000000000001', %L, '{"titel":"X","art":"uebung"}'))$$, :'org_a', :'org_a'), '42501', 'pilot kann keinen Termin anlegen');
select tests.als('a1');
select public.mitglied_rolle_aendern(tests.uid('p1'), 'leser');
select tests.als('p1');
select tests.fehler(format($$insert into public.termine (id, org_id, data) values ('52000000-0000-4000-8000-000000000001', %L, tests.dok('52000000-0000-4000-8000-000000000001', %L, '{"titel":"X","art":"uebung"}'))$$, :'org_a', :'org_a'), '42501', 'leser kann keinen Termin anlegen');

-- Teamleiter (Sachbearbeiter Drohne) legt an, ändert, löscht
select tests.als('p2');
insert into public.termine (id, org_id, data) values ('52000000-0000-4000-8000-000000000002', :'org_a', tests.dok('52000000-0000-4000-8000-000000000002', :'org_a', '{"titel":"Übung Hochwasser","art":"uebung"}'));
select tests.ok((select count(*) from public.termine) = 1, 'teamleiter legt Termin an und sieht ihn');
select tests.ok(tests.zeilen($$update public.termine set data = data || '{"titel":"Übung Hochwasser 2"}' where id = '52000000-0000-4000-8000-000000000002'$$) = 1, 'teamleiter ändert Termin');
select tests.fehler(format($$insert into public.termine (id, org_id, data) values ('52000000-0000-4000-8000-000000000009', %L, tests.dok('52000000-0000-4000-8000-000000000009', %L, '{"titel":"Fremd","art":"uebung"}'))$$, :'org_b', :'org_b'), '42501', 'teamleiter kann nicht in fremder Org anlegen');

-- Admin legt an und löscht (Grabstein)
select tests.als('a1');
insert into public.termine (id, org_id, data) values ('52000000-0000-4000-8000-000000000003', :'org_a', tests.dok('52000000-0000-4000-8000-000000000003', :'org_a', '{"titel":"Schulung","art":"schulung","ganztaegig":true}'));
select tests.ok(tests.zeilen($$update public.termine set data = data || '{"ort":"Feuerwehrhaus"}' where id = '52000000-0000-4000-8000-000000000003'$$) = 1, 'admin ändert Termin');
select tests.ok(tests.zeilen($$update public.termine set deleted = true where id = '52000000-0000-4000-8000-000000000003'$$) = 1, 'admin löscht Termin (Grabstein)');

-- Lesen für alle Mitglieder, aber keine Änderung durch Pilot/Leser
select tests.als('p1');
select tests.ok((select count(*) from public.termine) = 2, 'pilot sieht Termine (inkl. Grabstein)');
select tests.ok(tests.zeilen($$update public.termine set data = data || '{"titel":"Hack"}'$$) = 0, 'pilot kann Termin nicht ändern');
select tests.ok(tests.zeilen($$update public.termine set deleted = true$$) = 0, 'pilot kann Termin nicht löschen');
select tests.als('p1');
select tests.ok((select count(*) from public.termine) = 2, 'leser sieht Termine');
select tests.ok(tests.zeilen($$update public.termine set deleted = true$$) = 0, 'leser kann Termin nicht löschen');

-- Fremde Organisation
select tests.als('tb');
select tests.ok((select count(*) from public.termine) = 0, 'fremde Org sieht keine Termine');
select tests.ok(tests.zeilen($$update public.termine set deleted = true$$) = 0, 'fremde Org kann Termine nicht ändern');

-- Aufräumen der Rollen, RLS/Realtime
select tests.als('a1');
select public.mitglied_rolle_aendern(tests.uid('p2'), 'pilot');
select public.mitglied_rolle_aendern(tests.uid('p1'), 'pilot');
reset role;
select tests.ok((select relrowsecurity from pg_class where oid = 'public.termine'::regclass), 'RLS auf termine aktiv');
select tests.ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'termine'), 'termine in supabase_realtime');
select tests.ok(not has_table_privilege('anon', 'public.termine', 'select'), 'anon hat keinen Zugriff auf termine');
select tests.ok(not has_table_privilege('authenticated', 'public.termine', 'delete'), 'authenticated kann nicht hart löschen');

select 'TERMINE-TESTS BESTANDEN: ' || current_setting('tests.anzahl') as ergebnis;
