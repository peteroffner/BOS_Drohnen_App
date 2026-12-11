-- Pilotwechsel im Flug: Piloten aus fluege[*].pilotWechsel[*].pilotId gelten als „eigen“ (einsatz_ist_eigen).
-- Benutzer/Organisation stammen aus 10_rls_tests.sql (a1 = admin Org A, p1/p2 = Piloten P1/P2, tl = teamleiter).
\set P1 '10000000-0000-4000-8000-000000000001'
\set P2 '10000000-0000-4000-8000-000000000002'
\set E_WECHSEL '20000000-0000-4000-8000-000000000041'
\set E_OHNE    '20000000-0000-4000-8000-000000000042'
\set E_LEER    '20000000-0000-4000-8000-000000000043'

select tests.org('a1') as org_a \gset

-- Rollen unabhängig von vorherigen Testdateien festlegen: p1/p2 = pilot, tl = teamleiter
reset role;
select tests.als('a1');
select public.mitglied_rolle_aendern(tests.uid('p1'), 'pilot');
select public.mitglied_rolle_aendern(tests.uid('p2'), 'pilot');
select public.mitglied_rolle_aendern(tests.uid('tl'), 'teamleiter');
select tests.ok(public.meine_rolle() = 'admin', 'a1 ist admin');
-- E_WECHSEL: Flug von P1, P2 hat per Pilotwechsel übernommen (nicht in den Rollen, nicht Flug-Pilot)
-- E_OHNE:    Flug von P1 ohne pilotWechsel-Schlüssel
-- E_LEER:    Flug von P1 mit leerer pilotWechsel-Liste
insert into public.einsaetze (id, org_id, data) values
  (:'E_WECHSEL', :'org_a', tests.einsatz(:'E_WECHSEL', :'org_a', jsonb_build_object(
    'rollen', jsonb_build_object('pilot', jsonb_build_object('pilotId', :'P1', 'name', 'Paula')),
    'fluege', jsonb_build_array(jsonb_build_object('id', 'f1', 'nr', 1, 'pilotId', :'P1', 'geraetId', 'g',
      'start', '2026-12-11T10:00:00Z', 'zwischencheck', false,
      'pilotWechsel', jsonb_build_array(jsonb_build_object('zeit', '2026-12-11T10:12:00Z', 'pilotId', :'P2'))))))),
  (:'E_OHNE', :'org_a', tests.einsatz(:'E_OHNE', :'org_a', jsonb_build_object(
    'fluege', jsonb_build_array(jsonb_build_object('id', 'f1', 'nr', 1, 'pilotId', :'P1', 'geraetId', 'g',
      'start', '2026-12-11T10:00:00Z', 'zwischencheck', false))))),
  (:'E_LEER', :'org_a', tests.einsatz(:'E_LEER', :'org_a', jsonb_build_object(
    'fluege', jsonb_build_array(jsonb_build_object('id', 'f1', 'nr', 1, 'pilotId', :'P1', 'geraetId', 'g',
      'start', '2026-12-11T10:00:00Z', 'zwischencheck', false, 'pilotWechsel', '[]'::jsonb)))));

-- Funktion direkt (ohne RLS): Pilot-Zuordnung über mitglieder.pilot_id
select tests.als('p2');
select tests.ok(public.einsatz_ist_eigen(null, (select data from public.einsaetze where id = :'E_WECHSEL')), 'einsatz_ist_eigen: Pilot aus pilotWechsel gilt als eigen');
select tests.ok(not public.einsatz_ist_eigen(null, (select data from public.einsaetze where id = :'E_OHNE')), 'einsatz_ist_eigen: Flug ohne pilotWechsel-Schlüssel -> nicht eigen (kein Fehler)');
select tests.ok(not public.einsatz_ist_eigen(null, (select data from public.einsaetze where id = :'E_LEER')), 'einsatz_ist_eigen: leere pilotWechsel-Liste -> nicht eigen');
select tests.ok(not public.einsatz_ist_eigen(null, tests.einsatz(:'E_LEER', :'org_a', '{"fluege":[{"id":"f","pilotId":"x","pilotWechsel":null}]}')), 'einsatz_ist_eigen: pilotWechsel = null -> nicht eigen (kein Fehler)');

-- RLS: p2 darf den Einsatz bearbeiten (Flug landen), in dem er nur über pilotWechsel steht
select tests.ok(tests.zeilen(format($$update public.einsaetze set data = jsonb_set(data, '{fluege,0,landung}', '"2026-12-11T10:30:00Z"') where id = %L$$, :'E_WECHSEL')) = 1,
                'pilot (nur pilotWechsel) darf Einsatz bearbeiten und den Flug landen');
select tests.ok(tests.zeilen(format($$insert into public.einsaetze (id, org_id, data) select id, org_id, data || '{"grund":"upsert"}' from public.einsaetze where id = %L on conflict (id) do update set data = excluded.data, deleted = excluded.deleted$$, :'E_WECHSEL')) = 1,
                'pilot (nur pilotWechsel): Upsert (Sync-Push) möglich');

-- ohne Eintrag: weiterhin 0 Zeilen
select tests.ok(tests.zeilen(format($$update public.einsaetze set data = data || '{"grund":"x"}' where id = %L$$, :'E_OHNE')) = 0, 'pilot ohne Eintrag: Einsatz ohne pilotWechsel nicht änderbar');
select tests.ok(tests.zeilen(format($$update public.einsaetze set data = data || '{"grund":"x"}' where id = %L$$, :'E_LEER')) = 0, 'pilot ohne Eintrag: Einsatz mit leerer pilotWechsel-Liste nicht änderbar');

-- p1 (Flug-Pilot) bleibt berechtigt; p1 darf Pilotwechsel eintragen und damit p2 freischalten
select tests.als('p1');
select tests.ok(tests.zeilen(format($$update public.einsaetze set data = jsonb_set(data, '{fluege,0,pilotWechsel}', '[{"zeit":"2026-12-11T10:15:00Z","pilotId":"%s"}]') where id = %L$$, :'P2', :'E_OHNE')) = 1,
                'pilot (Flug-Pilot) trägt Pilotwechsel ein');
select tests.als('p2');
select tests.ok(tests.zeilen(format($$update public.einsaetze set data = data || '{"grund":"p2"}' where id = %L$$, :'E_OHNE')) = 1, 'nach Eintrag des Pilotwechsels darf der übernehmende Pilot bearbeiten');

-- Rollen weiterhin unverändert: teamleiter darf alles
select tests.als('tl');
select tests.ok(tests.zeilen(format($$update public.einsaetze set data = data || '{"grund":"tl"}' where id = %L$$, :'E_LEER')) = 1, 'teamleiter bearbeitet weiterhin jeden Einsatz');

reset role;
select 'Pilotwechsel-Tests bestanden' as ergebnis;
