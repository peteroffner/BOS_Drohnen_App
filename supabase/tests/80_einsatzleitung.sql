-- Einsatzleitung: Lagen, Teams, Objekte, Aufträge, Tagebuch, Fotos, Storage.
-- Läuft nach 10_rls_tests.sql (a1 = admin, tl = teamleiter/admin, p1/p2 = Piloten, x1 = leser, tb = fremde Org).
reset role;
select tests.org('a1') as org \gset
select tests.org('tb') as org_b \gset
select tests.als('a1');
select public.mitglied_rolle_aendern(tests.uid('tl'), 'teamleiter');
select public.mitglied_rolle_aendern(tests.uid('p1'), 'pilot');
select public.mitglied_rolle_aendern(tests.uid('p2'), 'leser');
select public.mitglied_rolle_aendern(tests.uid('x1'), 'leser');
select public.mitglied_entzogen_setzen(tests.uid('tl'), '{}');
select public.mitglied_entzogen_setzen(tests.uid('p1'), '{}');
reset role;
-- p1 ist Mitglied dieses Teams (Ersteller) und darf damit dessen Position melden (Migration …000020)
-- (created_by setzt der Server aus den JWT-Claims, daher „als p1“ ohne Rolle anlegen)
select tests.als('p1');
reset role;
insert into public.einsaetze (id, org_id, data) values
  ('80000000-0000-4000-8000-0000000000e1', :'org', tests.einsatz('80000000-0000-4000-8000-0000000000e1', :'org', '{"status":"laufend"}'));

-- Testdokumente (p2 = Rolle leser, aber Einsatzleiter der Lage)
create function tests.lage(p_id text, p_org uuid, p_leiter uuid, p_extra jsonb default '{}') returns jsonb
language sql immutable as $$
  select jsonb_build_object('id', p_id, 'orgId', p_org, 'name', 'Suche Hochfeld', 'status', 'aktiv',
    'beginn', '2026-11-12T10:00:00Z', 'einsatzleiter', jsonb_build_object('userId', p_leiter, 'name', 'EL', 'extern', true)) || p_extra
$$;
create function tests.kind(p_id text, p_org uuid, p_lage text, p_extra jsonb default '{}') returns jsonb
language sql immutable as $$
  select jsonb_build_object('id', p_id, 'orgId', p_org, 'lageId', p_lage) || p_extra
$$;
create function tests.objekt(p_id text, p_org uuid, p_lage text, p_art text default 'poi', p_extra jsonb default '{}') returns jsonb
language sql immutable as $$
  select tests.kind(p_id, p_org, p_lage, jsonb_build_object('art', p_art, 'name', 'Objekt',
    'geometrie', jsonb_build_object('typ', 'punkt', 'lat', 47.1, 'lng', 15.4)) || p_extra)
$$;
create function tests.auftrag(p_id text, p_org uuid, p_lage text, p_extra jsonb default '{}') returns jsonb
language sql immutable as $$
  select tests.kind(p_id, p_org, p_lage, jsonb_build_object('art', 'suche', 'prioritaet', 'normal', 'status', 'offen',
    'erteiltVon', 'EL', 'erteiltAm', '2026-11-12T10:00:00Z', 'statusVerlauf', '[]'::jsonb) || p_extra)
$$;
create function tests.tb_eintrag(p_id text, p_org uuid, p_lage text, p_user uuid, p_extra jsonb default '{}') returns jsonb
language sql stable as $$
  select tests.kind(p_id, p_org, p_lage, jsonb_build_object('userId', p_user, 'autor', 'Jemand', 'art', 'eintrag',
    'text', 'Lage erkundet', 'zeit', to_char((now() - interval '1 minute') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) || p_extra)
$$;
create function tests.ins(p_tabelle text, p_doc jsonb, p_zusatz text default '') returns text
language sql immutable as $$
  select format('insert into public.%I (id, org_id, data) values (%L, %L, %L::jsonb) %s', p_tabelle, p_doc ->> 'id', p_doc ->> 'orgId', p_doc, p_zusatz)
$$;
create function tests.upsert(p_tabelle text, p_doc jsonb) returns text
language sql immutable as $$
  select tests.ins(p_tabelle, p_doc, 'on conflict (id) do update set data = excluded.data, deleted = excluded.deleted')
$$;
grant execute on all functions in schema tests to authenticated, anon;

\set L1 '80000000-0000-4000-8000-000000000001'
\set L2 '80000000-0000-4000-8000-000000000002'
\set E1 '80000000-0000-4000-8000-0000000000e1'
\set O1 '80000000-0000-4000-8000-0000000000a1'
\set O2 '80000000-0000-4000-8000-0000000000a2'
\set A1 '80000000-0000-4000-8000-0000000000b1'
\set T1 '80000000-0000-4000-8000-0000000000c1'
\set T2 '80000000-0000-4000-8000-0000000000c2'
\set M1 '80000000-0000-4000-8000-0000000000d1'
select tests.uid('p2') as el \gset
select tests.uid('p1') as pil \gset
select tests.uid('x1') as les \gset

-- ------------------------------------------------------------ Anlegen
select tests.als('p1');
select tests.fehler(tests.ins('lagen', tests.lage(:'L1', :'org', :'el')), '42501', 'pilot kann keine Lage anlegen');
select tests.als('x1');
select tests.fehler(tests.ins('lagen', tests.lage(:'L1', :'org', :'el')), '42501', 'leser kann keine Lage anlegen');
select tests.als('tl');
select tests.fehler(tests.ins('lagen', tests.lage(:'L1', :'org', tests.uid('tb'))), '42501', 'Einsatzleiter aus fremder Org abgelehnt');
select tests.fehler(tests.ins('lagen', tests.lage(:'L1', :'org', :'el', '{"name":""}')), '23514', 'leerer Name abgelehnt');
select tests.fehler(tests.ins('lagen', tests.lage(:'L1', :'org_b', :'el')), '42501', 'keine Lage in fremder Org');
select tests.ok(tests.zeilen(tests.upsert('lagen', tests.lage(:'L1', :'org', :'el'))) = 1, 'teamleiter legt Lage an (Upsert)');

-- ------------------------------------------------------------ Lesen nur eigene Org
select tests.als('x1');
select tests.ok((select count(*) from public.lagen) = 1, 'leser sieht die Lage');
select tests.als('tb');
select tests.ok((select count(*) from public.lagen) = 0, 'fremde Org sieht keine Lage');
select tests.fehler(tests.ins('lage_tagebuch', tests.tb_eintrag(:'T1', :'org_b', :'L1', tests.uid('tb'))), '42501', 'fremde Org kann nicht in unsere Lage schreiben');
select tests.ok(not public.lage_darf_fuehren(:'L1') and not public.lage_darf_melden(:'L1'), 'fremde Org: kein Führen/Melden');

-- ------------------------------------------------------------ leser ohne Funktion: nur lesen
select tests.als('x1');
select tests.fehler(tests.ins('lage_objekte', tests.objekt(:'O1', :'org', :'L1')), '42501', 'leser: kein Objekt');
select tests.fehler(tests.ins('lage_objekte', tests.objekt(:'O1', :'org', :'L1', 'befund')), '42501', 'leser: kein Befund');
select tests.fehler(tests.ins('lage_teams', tests.kind(:'L1' || '_' || :'E1', :'org', :'L1', jsonb_build_object('einsatzId', :'E1', 'status', 'bereit'))), '42501', 'leser: kein Teamstatus');
select tests.fehler(tests.ins('lage_tagebuch', tests.tb_eintrag(:'T1', :'org', :'L1', :'les')), '42501', 'leser: kein Tagebuch-Eintrag');
select tests.ok(tests.zeilen($$update public.lagen set data = data || '{"name":"Hack"}'$$) = 0, 'leser kann Lage nicht ändern');

-- ------------------------------------------------------------ leser als Einsatzleiter kann führen
select tests.als('p2');
select tests.ok(public.lage_darf_fuehren(:'L1'), 'leser-Einsatzleiter darf führen');
select tests.ok(tests.zeilen(tests.upsert('lagen', tests.lage(:'L1', :'org', :'el', '{"ort":"Hochfeld"}'))) = 1, 'leser-Einsatzleiter ändert Lage per Upsert');
select tests.ok(tests.zeilen(tests.upsert('lage_objekte', tests.objekt(:'O1', :'org', :'L1'))) = 1, 'leser-Einsatzleiter legt Objekt an');
select tests.ok(tests.zeilen(tests.upsert('auftraege', tests.auftrag(:'A1', :'org', :'L1'))) = 1, 'leser-Einsatzleiter erteilt Auftrag');
select tests.fehler(tests.ins('lagen', tests.lage(:'L2', :'org', :'el')), '42501', 'Einsatzleiter darf keine neue Lage anlegen');

-- ------------------------------------------------------------ pilot: melden, nicht führen
select tests.als('p1');
select tests.ok(not public.lage_darf_fuehren(:'L1') and public.lage_darf_melden(:'L1'), 'pilot: melden ja, führen nein');
select tests.ok(tests.zeilen($$update public.lagen set data = data || '{"name":"Hack"}'$$) = 0, 'pilot kann Lage nicht ändern');
select tests.fehler(tests.upsert('lagen', tests.lage(:'L1', :'org', :'pil')), '42501', 'pilot kann sich nicht zum Einsatzleiter machen');
select tests.fehler(tests.ins('lage_objekte', tests.objekt(:'O2', :'org', :'L1')), '42501', 'pilot: kein POI');
select tests.ok(tests.zeilen(tests.upsert('lage_objekte', tests.objekt(:'O2', :'org', :'L1', 'befund'))) = 1, 'pilot meldet Befund');
select tests.ok(tests.zeilen(tests.upsert('lage_objekte', tests.objekt(:'O2', :'org', :'L1', 'befund', '{"notiz":"Rucksack"}'))) = 1, 'pilot ergänzt eigenen Befund');
select tests.fehler(tests.upsert('lage_objekte', tests.objekt(:'O2', :'org', :'L1', 'poi')), '42501', 'pilot kann Befund nicht umwandeln');
select tests.ok(tests.zeilen(format($$update public.lage_objekte set data = data || '{"name":"Hack"}' where id = %L$$, :'O1')) = 0, 'pilot kann fremdes Objekt nicht ändern');
select tests.fehler(format($$update public.lage_objekte set deleted = true where id = %L$$, :'O2'), '42501', 'pilot kann Befund nicht löschen');
select tests.fehler(tests.ins('auftraege', tests.auftrag('80000000-0000-4000-8000-0000000000b2', :'org', :'L1')), '42501', 'pilot kann keinen Auftrag erteilen');
select tests.fehler(format($$update public.auftraege set data = data || '{"prioritaet":"dringend"}' where id = %L$$, :'A1'), '42501', 'pilot kann Priorität nicht ändern');
select tests.fehler(format($$update public.auftraege set data = data || '{"status":"erledigt"}' where id = %L$$, :'A1'), '42501', 'Statuswechsel ohne Verlauf abgelehnt');
select tests.fehler(tests.upsert('auftraege', tests.auftrag(:'A1', :'org', :'L1', jsonb_build_object('status', 'in_arbeit', 'statusVerlauf',
  jsonb_build_array(jsonb_build_object('zeit', '2026-11-12T11:00:00Z', 'status', 'in_arbeit', 'von', 'P1', 'userId', :'el'))))), '42501', 'Verlaufseintrag im fremden Namen abgelehnt');
select tests.ok(tests.zeilen(tests.upsert('auftraege', tests.auftrag(:'A1', :'org', :'L1', jsonb_build_object('status', 'in_arbeit', 'statusVerlauf',
  jsonb_build_array(jsonb_build_object('zeit', '2026-11-12T11:00:00Z', 'status', 'in_arbeit', 'von', 'P1', 'userId', :'pil')))))) = 1, 'pilot meldet Auftragsstatus (Upsert)');
select tests.fehler(format($$update public.auftraege set data = data || '{"statusVerlauf":[]}' where id = %L$$, :'A1'), '42501', 'Statusverlauf nicht kürzbar');
select tests.ok(tests.zeilen(tests.upsert('lage_teams', tests.kind(:'L1' || '_' || :'E1', :'org', :'L1', jsonb_build_object('einsatzId', :'E1', 'status', 'bereit', 'aktualisiertVon', :'pil')))) = 1, 'pilot meldet Teamstatus');
select tests.ok(tests.zeilen(tests.upsert('lage_teams', tests.kind(:'L1' || '_' || :'E1', :'org', :'L1', jsonb_build_object('einsatzId', :'E1', 'status', 'akku', 'aktualisiertVon', :'pil', 'position', '{"lat":47,"lng":15}'::jsonb)))) = 1, 'pilot aktualisiert Teamstatus + Position');
select tests.fehler(format($$update public.lage_teams set deleted = true where data->>'lageId' = %L$$, :'L1'), '42501', 'pilot kann Team nicht löschen');
select tests.fehler(tests.ins('lage_teams', tests.kind(:'L1' || '_x', :'org', :'L1', jsonb_build_object('einsatzId', :'E1', 'status', 'bereit'))), '23514', 'Team-id muss lageId_einsatzId sein');
select tests.fehler(format($$update public.lage_teams set data = data || '{"position":{"lat":99,"lng":15}}' where data->>'lageId' = %L$$, :'L1'), '23514', 'ungültige Koordinaten abgelehnt');
select tests.fehler(tests.ins('lage_objekte', tests.objekt('80000000-0000-4000-8000-0000000000a9', :'org', :'L1', 'befund',
  jsonb_build_object('geometrie', jsonb_build_object('typ', 'polygon', 'punkte', (select jsonb_agg('{"lat":47,"lng":15}'::jsonb) from generate_series(1, 201)))))), '23514', 'Polygon mit 201 Punkten abgelehnt');

-- ------------------------------------------------------------ Tagebuch
select tests.fehler(tests.ins('lage_tagebuch', tests.tb_eintrag(:'T1', :'org', :'L1', :'el')), '42501', 'Tagebuch: fremde userId abgelehnt');
select tests.fehler(tests.ins('lage_tagebuch', tests.tb_eintrag(:'T1', :'org', :'L1', :'pil', '{"zeit":"2099-01-01T00:00:00Z"}')), '42501', 'Tagebuch: Zukunft abgelehnt');
select tests.fehler(tests.ins('lage_tagebuch', tests.tb_eintrag(:'T1', :'org', :'L1', :'pil', jsonb_build_object('text', repeat('x', 2001)))), '23514', 'Tagebuch: über 2000 Zeichen abgelehnt');
select tests.ok(tests.zeilen(tests.ins('lage_tagebuch', tests.tb_eintrag(:'T1', :'org', :'L1', :'pil'), 'on conflict (id) do nothing')) = 1, 'pilot schreibt Tagebuch');
select tests.ok(tests.zeilen(tests.ins('lage_tagebuch', tests.tb_eintrag(:'T1', :'org', :'L1', :'pil'), 'on conflict (id) do nothing')) = 0, 'erneutes Senden (ignore duplicates) ist unschädlich');
select tests.fehler($$update public.lage_tagebuch set data = data || '{"text":"Hack"}'$$, '42501', 'Tagebuch: kein UPDATE (pilot)');
select tests.fehler($$delete from public.lage_tagebuch$$, '42501', 'Tagebuch: kein DELETE (pilot)');
select tests.als('a1');
select tests.fehler($$update public.lage_tagebuch set deleted = true$$, '42501', 'Tagebuch: auch Admin kann nicht löschen');
reset role;
select tests.fehler($$update public.lage_tagebuch set data = data || '{"text":"Hack"}'$$, '42501', 'Tagebuch: auch Superuser/service_role kann nicht ändern');

-- ------------------------------------------------------------ Fotos (Metadaten) + Storage
select tests.als('p1');
\set pfad :org '/' :L1 '/' :M1 '.jpg'
create temporary table foto as select tests.kind(:'M1', :'org', :'L1', jsonb_build_object('pfad', :'pfad', 'mime', 'image/jpeg', 'groesse', 1000,
  'erstelltAm', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'loeschenAb', to_char((now() + interval '7 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))) as d;
select tests.fehler(tests.ins('lage_medien', d || jsonb_build_object('pfad', :'org_b' || '/x/y.jpg')), '42501', 'Foto: fremder Pfad abgelehnt') from foto;
select tests.fehler(tests.ins('lage_medien', d || '{"loeschenAb":"2099-01-01T00:00:00Z"}'), '42501', 'Foto: Löschfrist über 7 Tage abgelehnt') from foto;
select tests.ok(tests.zeilen(tests.upsert('lage_medien', d)) = 1, 'pilot legt Foto-Metadaten an') from foto;
select tests.fehler($$update public.lage_medien set data = data || '{"loeschenAb":"2099-01-01T00:00:00Z"}'$$, '42501', 'Foto: Löschfrist unveränderlich');
select tests.ok(tests.zeilen(format($$insert into storage.objects (bucket_id, name) values ('lage-medien', %L)$$, :'pfad')) = 1, 'Storage: pilot lädt hoch');
select tests.fehler(format($$insert into storage.objects (bucket_id, name) values ('lage-medien', %L)$$, :'org_b' || '/' || :'L1' || '/' || :'M1' || '.jpg'), '42501', 'Storage: fremder Org-Ordner abgelehnt');
select tests.fehler(format($$insert into storage.objects (bucket_id, name) values ('lage-medien', %L)$$, :'org' || '/' || :'L1' || '/' || :'M1' || '.svg'), '42501', 'Storage: Dateiendung svg abgelehnt');
select tests.fehler(format($$insert into storage.objects (bucket_id, name) values ('lage-medien', %L)$$, :'org' || '/' || :'L2' || '/' || :'M1' || '.jpg'), '42501', 'Storage: unbekannte Lage abgelehnt');
select tests.ok(tests.zeilen($$update storage.objects set name = name$$) = 0, 'Storage: kein Überschreiben');
select tests.ok(tests.zeilen($$delete from storage.objects$$) = 0, 'Storage: pilot kann nicht löschen');
select tests.als('x1');
select tests.ok((select count(*) from storage.objects) = 0, 'Storage: leser ohne Funktion sieht keine Dateien');
select tests.ok((select count(*) from public.lage_medien) = 1, 'leser sieht Foto-Metadaten');
select tests.fehler(format($$insert into storage.objects (bucket_id, name) values ('lage-medien', %L)$$, :'org' || '/' || :'L1' || '/' || :'O1' || '.jpg'), '42501', 'Storage: leser kann nicht hochladen');
select tests.als('tb');
select tests.ok((select count(*) from storage.objects) = 0, 'Storage: fremde Org sieht nichts');
select tests.als('p2');
select tests.ok(tests.zeilen($$delete from storage.objects$$) = 1, 'Storage: Einsatzleiter darf löschen');
reset role;
select tests.ok((select not public and file_size_limit = 10485760 and allowed_mime_types = array['image/jpeg','image/png','image/webp']
  from storage.buckets where id = 'lage-medien'), 'Bucket privat mit Größen- und Typlimit');

-- ------------------------------------------------------------ Freischaltungen
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('p1'), array['modul.einsatzleitung']);
select tests.als('p1');
select tests.fehler(tests.ins('lage_tagebuch', tests.tb_eintrag(:'T2', :'org', :'L1', :'pil')), '42501', 'Modul entzogen: Tagebuch abgelehnt');
select tests.fehler($$update public.lage_teams set data = data || '{"status":"pause"}'$$, '42501', 'Modul entzogen: Teamstatus abgelehnt');
select tests.fehler(format($$insert into storage.objects (bucket_id, name) values ('lage-medien', %L)$$, :'pfad'), '42501', 'Modul entzogen: Upload abgelehnt');
select tests.ok((select count(*) from public.lagen) = 1, 'Modul entzogen: Lesen bleibt');
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('p1'), array['lage.melden']);
select tests.als('p1');
select tests.fehler($$update public.lage_teams set data = data || '{"status":"pause"}'$$, '42501', 'lage.melden entzogen: Teamstatus abgelehnt');
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('p1'), '{}');
select public.mitglied_entzogen_setzen(tests.uid('tl'), array['lage.anlegen']);
select tests.als('tl');
select tests.fehler(tests.ins('lagen', tests.lage(:'L2', :'org', :'el')), '42501', 'lage.anlegen entzogen: Anlegen abgelehnt');
select tests.ok(tests.zeilen(tests.upsert('lagen', tests.lage(:'L1', :'org', :'el', '{"ort":"Neu"}'))) = 1, 'lage.anlegen entzogen: Ändern erlaubt');
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), array['lage.fuehren']);
select tests.als('tl');
select tests.fehler(format($$update public.lagen set data = data || '{"ort":"x"}' where id = %L$$, :'L1'), '42501', 'lage.fuehren entzogen: Lage ändern abgelehnt');
select tests.fehler(tests.ins('auftraege', tests.auftrag('80000000-0000-4000-8000-0000000000b3', :'org', :'L1')), '42501', 'lage.fuehren entzogen: Auftrag abgelehnt');
select tests.als('a1');
select public.mitglied_entzogen_setzen(tests.uid('tl'), '{}');

-- ------------------------------------------------------------ Übergabe der Einsatzleitung
select tests.als('p2');
select tests.ok(tests.zeilen(tests.upsert('lagen', tests.lage(:'L1', :'org', :'les'))) = 1, 'Einsatzleiter übergibt die Leitung');
select tests.ok(not public.lage_darf_fuehren(:'L1'), 'alter Einsatzleiter führt nicht mehr');
-- deshalb sendet der Client Tagebuch & Co. VOR dem Wechsel des Einsatzleiters
select tests.fehler(tests.ins('lage_tagebuch', tests.tb_eintrag('80000000-0000-4000-8000-0000000000c9', :'org', :'L1', :'el')), '42501', 'ehemaliger leser-Einsatzleiter kann nichts mehr nachreichen');
select tests.ok(tests.zeilen($$update public.lagen set data = data || '{"name":"Hack"}'$$) = 0, 'alter Einsatzleiter kann nichts mehr ändern');

-- ------------------------------------------------------------ beendete Lage
select to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as ende \gset
select tests.als('tl');
select tests.fehler(format($$update public.lagen set data = data || '{"status":"beendet"}' where id = %L$$, :'L1'), '23514', 'Beenden ohne Ende abgelehnt');
select tests.ok(tests.zeilen(format($$update public.lagen set data = data || jsonb_build_object('status','beendet','ende',%L) where id = %L$$, :'ende', :'L1')) = 1, 'teamleiter beendet die Lage');
select tests.ok(tests.zeilen(format($$update public.lagen set data = data where id = %L$$, :'L1')) = 1, 'unveränderte Wiederholung erlaubt');
select tests.fehler(format($$update public.lagen set data = data || '{"status":"aktiv"}' where id = %L$$, :'L1'), '42501', 'teamleiter kann nicht reaktivieren');
select tests.fehler(tests.ins('lage_objekte', tests.objekt('80000000-0000-4000-8000-0000000000a3', :'org', :'L1')), '42501', 'beendete Lage: kein neues Objekt');
select tests.als('p1');
select tests.fehler($$update public.lage_teams set data = data || '{"status":"pause"}'$$, '42501', 'beendete Lage: kein Teamstatus');
select tests.fehler(tests.ins('lage_tagebuch', tests.tb_eintrag(:'T2', :'org', :'L1', :'pil',
  jsonb_build_object('zeit', to_char((now() + interval '2 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))), '42501', 'beendete Lage: kein neuer Tagebuch-Eintrag');
select tests.ok(tests.zeilen(tests.ins('lage_tagebuch', tests.tb_eintrag(:'T2', :'org', :'L1', :'pil'))) = 1, 'offline erfasster Eintrag von vor dem Ende wird nachgereicht');
select tests.fehler(format($$insert into storage.objects (bucket_id, name) values ('lage-medien', %L)$$, :'pfad'), '42501', 'beendete Lage: kein Upload');
select tests.als('a1');
select tests.ok(tests.zeilen(format($$update public.lagen set data = (data - 'ende') || '{"status":"aktiv"}' where id = %L$$, :'L1')) = 1, 'admin reaktiviert');

-- ------------------------------------------------------------ Einsatz.lageId
select tests.als('tl');
select tests.ok(tests.zeilen(format($$update public.einsaetze set data = data || jsonb_build_object('lageId', %L, 'teamName', 'Hornisse 1') where id = %L$$, :'L1', :'E1')) = 1, 'laufender Einsatz wird der Lage zugeordnet');

-- ------------------------------------------------------------ anon / Rechte
reset role;
set role anon;
select tests.fehler($$select * from public.lagen$$, '42501', 'anon: kein Lesen');
select tests.fehler($$select public.lage_darf_fuehren('x')$$, '42501', 'anon: kein Funktionsaufruf');
select tests.ok((select count(*) from storage.objects) = 0, 'anon: Storage leer');
reset role;
select tests.ok(not exists (select 1 from unnest(array['lagen','lage_teams','lage_objekte','auftraege','lage_tagebuch','lage_medien']) t,
  unnest(array['select','insert','update','delete']) r where has_table_privilege('anon', 'public.' || t, r)), 'anon hat keine Tabellenrechte');
select tests.ok(not exists (select 1 from unnest(array['lagen','lage_teams','lage_objekte','auftraege','lage_tagebuch','lage_medien']) t
  where has_table_privilege('authenticated', 'public.' || t, 'delete')), 'kein hartes Löschen für authenticated');

select tests.als('a1');
select public.mitglied_rolle_aendern(tests.uid('p2'), 'pilot');
reset role;
select 'EINSATZLEITUNG-TESTS BESTANDEN: ' || current_setting('tests.anzahl');
