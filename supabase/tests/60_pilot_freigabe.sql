-- Nicht-Administratoren dürfen beim Anlegen keine (auch keine „wahre“) Freigabe setzen.
reset role;
select tests.als('a1');
select public.mitglied_rolle_aendern(tests.uid('p2'), 'teamleiter');
select tests.org('a1') as org \gset
select tests.als('p2');
select tests.fehler(format($$insert into public.piloten (id, org_id, data) values ('60000000-0000-4000-8000-000000000001', %L,
  tests.pilot('60000000-0000-4000-8000-000000000001', %L, '{"freigabe":{"erteilt":true}}'))$$, :'org', :'org'),
  '42501', 'teamleiter: Freigabe true beim Anlegen abgelehnt');
select tests.fehler(format($$insert into public.piloten (id, org_id, data) values ('60000000-0000-4000-8000-000000000002', %L,
  tests.pilot('60000000-0000-4000-8000-000000000002', %L, '{"freigabe":{"erteilt":1}}'))$$, :'org', :'org'),
  '42501', 'teamleiter: Freigabe 1 beim Anlegen abgelehnt');
select tests.fehler(format($$insert into public.piloten (id, org_id, data) values ('60000000-0000-4000-8000-000000000003', %L,
  tests.pilot('60000000-0000-4000-8000-000000000003', %L, '{"freigabe":{"erteilt":"ja"}}'))$$, :'org', :'org'),
  '42501', 'teamleiter: Freigabe "ja" beim Anlegen abgelehnt');
select tests.ok(tests.zeilen(format($$insert into public.piloten (id, org_id, data) values ('60000000-0000-4000-8000-000000000004', %L,
  tests.pilot('60000000-0000-4000-8000-000000000004', %L, '{"freigabe":{"erteilt":false}}'))$$, :'org', :'org')) = 1,
  'teamleiter: Pilot ohne Freigabe anlegen erlaubt');
select tests.als('a1');
select tests.ok(tests.zeilen(format($$insert into public.piloten (id, org_id, data) values ('60000000-0000-4000-8000-000000000005', %L,
  tests.pilot('60000000-0000-4000-8000-000000000005', %L, '{"freigabe":{"erteilt":true}}'))$$, :'org', :'org')) = 1,
  'admin: Pilot mit Freigabe anlegen erlaubt');
reset role;
select 'PILOT-FREIGABE: Tests bestanden: ' || current_setting('tests.anzahl');
