-- Einsatzleitung: Symbole, externe Teams ohne App, Teamposition (Migration …000020).
-- Läuft nach 85 (a1 = admin, tl = teamleiter, p1 = pilot, p2 = leser).
reset role;
select tests.org('a1') as org \gset
select tests.als('a1');
select public.mitglied_rolle_aendern(tests.uid('tl'), 'teamleiter');
select public.mitglied_rolle_aendern(tests.uid('p1'), 'pilot');
select public.mitglied_rolle_aendern(tests.uid('p2'), 'leser');
select public.mitglied_entzogen_setzen(tests.uid('tl'), '{}');
select public.mitglied_entzogen_setzen(tests.uid('p1'), '{}');
reset role;

\set L '86000000-0000-4000-8000-000000000001'
\set L2 '86000000-0000-4000-8000-000000000002'
\set E2 '86000000-0000-4000-8000-0000000000e2'
\set E3 '86000000-0000-4000-8000-0000000000e3'
\set O1 '86000000-0000-4000-8000-0000000000a1'
\set A1 '86000000-0000-4000-8000-0000000000b1'
\set X '86000000-0000-4000-8000-0000000000c1'
\set Y '86000000-0000-4000-8000-0000000000c2'
select tests.uid('p2') as el \gset
-- E2: eigenes Team von p1, E3: fremdes Team
-- (created_by setzt der Server aus den JWT-Claims)
select tests.als('p1');
reset role;
insert into public.einsaetze (id, org_id, data) values (:'E2', :'org', tests.einsatz(:'E2', :'org', '{"status":"laufend"}'));
select tests.als('tl');
reset role;
insert into public.einsaetze (id, org_id, data) values (:'E3', :'org', tests.einsatz(:'E3', :'org', '{"status":"laufend"}'));

create function tests.extern(p_lage text, p_uuid text, p_org uuid, p_extra jsonb default '{}') returns jsonb
language sql immutable as $$
  select tests.kind(p_lage || '_ext_' || p_uuid, p_org, p_lage,
    jsonb_build_object('extern', true, 'status', 'bereit', 'teamName', 'Rotes Kreuz 1') || p_extra)
$$;
create function tests.team(p_id text, p_patch jsonb) returns text language sql immutable as $$
  select format('update public.lage_teams set data = data || %L::jsonb where id = %L', p_patch, p_id)
$$;
grant execute on function tests.extern(text, text, uuid, jsonb), tests.team(text, jsonb) to authenticated;

select tests.als('tl');
select tests.ok(tests.zeilen(tests.upsert('lagen', tests.lage(:'L', :'org', :'el'))) = 1, 'Lage angelegt');
select tests.ok(tests.zeilen(tests.upsert('lagen', tests.lage(:'L2', :'org', :'el'))) = 1, 'zweite Lage angelegt');

-- ------------------------------------------------------------ Symbole
select tests.ok(tests.zeilen(tests.upsert('lage_objekte', tests.objekt(:'O1', :'org', :'L', 'poi', '{"symbol":"person"}'))) = 1, 'Markierung mit Symbol');
select tests.fehler(format($$update public.lage_objekte set data = data || '{"symbol":"<svg onload=x>"}' where id = %L$$, :'O1'), '23514', 'ungültiges Symbol abgelehnt');
select tests.fehler(format($$update public.lage_objekte set data = data || '{"symbol":5}' where id = %L$$, :'O1'), '23514', 'Symbol muss Text sein');
select tests.ok(tests.zeilen(format($$update public.lage_objekte set data = data - 'symbol' where id = %L$$, :'O1')) = 1, 'ohne Symbol erlaubt');

-- ------------------------------------------------------------ externes Team anlegen
select tests.als('p1');
select tests.fehler(tests.ins('lage_teams', tests.extern(:'L', :'X', :'org')), '42501', 'pilot kann kein externes Team anlegen');
select tests.fehler(tests.upsert('lage_teams', tests.extern(:'L', :'X', :'org')), '42501', 'pilot: auch nicht per Upsert');
select tests.als('tl');
select tests.fehler(tests.ins('lage_teams', tests.extern(:'L', :'X', :'org') - 'extern'), '23514', 'ohne extern-Kennzeichen abgelehnt');
select tests.fehler(tests.ins('lage_teams', tests.extern(:'L', :'X', :'org', '{"extern":"true"}')), '23514', 'extern muss boolean sein');
select tests.fehler(tests.ins('lage_teams', tests.extern(:'L', :'X', :'org', jsonb_build_object('einsatzId', :'E2'))), '23514', 'externes Team ohne einsatzId');
select tests.fehler(tests.ins('lage_teams', tests.extern(:'L', 'x', :'org')), '23514', 'externe id muss uuid enthalten');
select tests.fehler(tests.ins('lage_teams', tests.extern(:'L', :'X', :'org', '{"teamName":""}')), '23514', 'Teamname Pflicht');
select tests.fehler(tests.ins('lage_teams', tests.extern(:'L', :'X', :'org', jsonb_build_object('teamName', repeat('x', 101)))), '23514', 'Teamname über 100 abgelehnt');
select tests.fehler(tests.ins('lage_teams', tests.extern(:'L', :'X', :'org', jsonb_build_object('organisation', repeat('x', 201)))), '23514', 'Organisation über 200 abgelehnt');
select tests.fehler(tests.ins('lage_teams', tests.extern(:'L', :'X', :'org', jsonb_build_object('drohne', repeat('x', 201)))), '23514', 'Drohne über 200 abgelehnt');
select tests.fehler(tests.ins('lage_teams', tests.extern(:'L', :'X', :'org', jsonb_build_object('pilot', repeat('x', 201)))), '23514', 'Pilot über 200 abgelehnt');
select tests.fehler(tests.ins('lage_teams', tests.extern(:'L', :'X', :'org', jsonb_build_object('kontakt', repeat('x', 201)))), '23514', 'Kontakt über 200 abgelehnt');
select tests.ok(tests.zeilen(tests.upsert('lage_teams', tests.extern(:'L', :'X', :'org',
  jsonb_build_object('organisation', repeat('x', 200), 'kontakt', 'Florian 1')))) = 1, 'teamleiter legt externes Team an');
select :'L' || '_ext_' || :'X' as ext \gset
select tests.ok(tests.zeilen(tests.team(:'ext', '{"status":"fliegt","position":{"lat":47,"lng":15,"quelle":"manuell"}}')) = 1, 'Führender setzt Status und Position');
select tests.fehler(tests.team(:'ext', '{"position":{"lat":47,"lng":15,"quelle":"raten"}}'), '23514', 'unbekannte Positionsquelle abgelehnt');
select tests.fehler(format($$update public.lage_teams set data = data - 'extern' where id = %L$$, :'ext'), '23514', 'extern unveränderlich');

select tests.als('p1');
select tests.ok(tests.zeilen(tests.team(:'ext', '{"status":"pause"}')) = 0, 'pilot ändert externes Team nicht');
select tests.fehler(tests.upsert('lage_teams', tests.extern(:'L', :'X', :'org', '{"status":"pause"}')), '42501', 'pilot: auch nicht per Upsert (externes Team)');

-- ------------------------------------------------------------ Position von Teams
select tests.als('tl');
select tests.ok(tests.zeilen(tests.upsert('lage_teams', tests.kind(:'L' || '_' || :'E3', :'org', :'L',
  jsonb_build_object('einsatzId', :'E3', 'status', 'bereit')))) = 1, 'fremdes Team angemeldet');
select tests.als('a1');
select tests.ok(tests.zeilen(tests.team(:'L' || '_' || :'E3', '{"position":{"lat":47.1,"lng":15.1,"quelle":"manuell"}}')) = 1, 'Führender ändert Position eines fremden Teams');
select tests.als('p1');
select tests.fehler(tests.team(:'L' || '_' || :'E3', '{"position":{"lat":47.2,"lng":15.2,"quelle":"manuell"}}'), '42501', 'pilot ändert Position eines fremden Teams nicht');
select tests.fehler(tests.team(:'L' || '_' || :'E3', '{"position":{"lat":47.2,"lng":15.2}}'), '42501', 'auch nicht ohne quelle');
select tests.fehler(format($$update public.lage_teams set data = data - 'position' where id = %L$$, :'L' || '_' || :'E3'), '42501', 'pilot entfernt fremde Position nicht');
select tests.ok(tests.zeilen(tests.team(:'L' || '_' || :'E3', '{"status":"pause"}')) = 1, 'Statusregel unverändert');
select tests.ok(tests.zeilen(tests.upsert('lage_teams', tests.kind(:'L' || '_' || :'E2', :'org', :'L',
  jsonb_build_object('einsatzId', :'E2', 'status', 'bereit', 'position', '{"lat":47,"lng":15,"quelle":"gps"}'::jsonb)))) = 1, 'pilot meldet Position des eigenen Teams');
select tests.ok(tests.zeilen(tests.team(:'L' || '_' || :'E2', '{"position":{"lat":47.3,"lng":15.3,"quelle":"manuell"}}')) = 1, 'pilot setzt eigene Position manuell');

-- ------------------------------------------------------------ Auftrag an externes Team
select tests.als('tl');
select tests.ok(tests.zeilen(tests.upsert('auftraege', tests.auftrag(:'A1', :'org', :'L', jsonb_build_object('einsatzId', :'ext')))) = 1, 'Auftrag an externes Team');
select tests.fehler(tests.ins('auftraege', tests.auftrag(:'Y', :'org', :'L2', jsonb_build_object('einsatzId', :'ext'))), '23514', 'externes Team einer anderen Lage abgelehnt');
select tests.fehler(tests.ins('auftraege', tests.auftrag(:'Y', :'org', :'L', jsonb_build_object('einsatzId', :'L' || '_ext_' || :'Y'))), '23514', 'unbekanntes externes Team abgelehnt');

-- ------------------------------------------------------------ lage.fuehren entzogen
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), '{lage.fuehren}');
select tests.als('tl');
select tests.fehler(tests.team(:'ext', '{"status":"pause"}'), '42501', 'lage.fuehren entzogen: externes Team gesperrt');
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), '{}');
reset role;
