-- Web Push: Abos, VAPID-Konfiguration. Unabhängig von den übrigen Testdaten.
reset role;
delete from tests.benutzer where name like 'push_%';
select tests.registrieren('push_a', 'push_a@example.org') as a \gset
select tests.registrieren('push_b', 'push_b@example.org') as b \gset
select tests.registrieren('push_x', 'push_x@example.org') as x \gset
insert into public.organisationen (id, org_id, data) values
  ('90000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000001',
   '{"id":"90000000-0000-4000-8000-000000000001","name":"Push-Org"}');
insert into public.mitglieder (org_id, user_id, rolle) values
  ('90000000-0000-4000-8000-000000000001', :'a', 'admin'),
  ('90000000-0000-4000-8000-000000000001', :'b', 'pilot');

select tests.ok((select bool_and(relrowsecurity) from pg_class where oid in
  ('public.push_abos'::regclass, 'public.push_config'::regclass)), 'RLS auf push_abos und push_config aktiv');
select tests.ok(not exists (select 1 from pg_policies where tablename = 'push_config'), 'push_config hat keine Policy');
select tests.ok(not has_table_privilege(r, 'public.push_config', p), r || ': kein ' || p || ' auf push_config')
  from unnest(array['anon','authenticated']) r, unnest(array['select','insert','update','delete']) p;
select tests.ok(not has_table_privilege('authenticated', 'public.push_abos', p), 'authenticated: kein direktes ' || p || ' auf push_abos')
  from unnest(array['insert','update']) p;
select tests.ok(not has_table_privilege('anon', 'public.push_abos', p), 'anon: kein ' || p || ' auf push_abos')
  from unnest(array['select','insert','update','delete']) p;
select tests.ok(not has_function_privilege('anon', f, 'execute'), 'anon: kein Zugriff auf ' || f)
  from unnest(array['public.push_abo_speichern(text,text,text)', 'public.push_abo_loeschen(text)',
    'public.push_public_key()', 'public.push_cron_aufruf()', 'public.push_zeitplan_einrichten()']) f;
select tests.ok(not has_function_privilege('authenticated', f, 'execute'), 'authenticated: kein Zugriff auf ' || f)
  from unnest(array['public.push_cron_aufruf()', 'public.push_zeitplan_einrichten()']) f;
select tests.ok((select length(cron_token) >= 64 from public.push_config), 'Cron-Token wurde zufällig erzeugt');

-- Speichern
select repeat('A', 87) as p, repeat('B', 22) as s \gset
select tests.als('push_a');
select public.push_abo_speichern('https://fcm.googleapis.com/fcm/send/abc:def_-1', :'p', :'s');
select public.push_abo_speichern('https://updates.push.services.mozilla.com/wpush/v2/gAAA', :'p', :'s');
select public.push_abo_speichern('https://wns2-par02p.notify.windows.com/w/?token=BQYA%2fx%3d', :'p', :'s');
select public.push_abo_speichern('https://web.push.apple.com/QGx', :'p', :'s');
select public.push_abo_speichern('https://web.push.apple.com/QGx', :'p', :'s');
select tests.ok((select count(*) = 4 from public.push_abos), 'bekannte Push-Dienste werden angenommen, Upsert ohne Duplikat');

select tests.fehler(format('select public.push_abo_speichern(%L, %L, %L)', u, :'p', :'s'), '22023', 'abgelehnt: ' || u)
  from unnest(array[
    'http://fcm.googleapis.com/fcm/send/x', 'https://evil.example.com/x', 'https://storage.googleapis.com/x',
    'https://fcm.googleapis.com.evil.com/x', 'https://evilfcm.googleapis.com/x', 'https://evil.com/fcm.googleapis.com/x',
    'https://fcm.googleapis.com@evil.com/x', 'https://evil.com\@web.push.apple.com/x', 'https://evil.com#.notify.windows.com/x',
    'https://web.push.apple.com:8080/x', 'https://127.0.0.1/x', 'https://xpush.services.mozilla.com/x',
    'https://web.push.apple.com/a b', 'https://web.push.apple.com/' || repeat('a', 1000)]) u;
select tests.fehler($$select public.push_abo_speichern(null, null, null)$$, '22023', 'NULL abgelehnt');
select tests.fehler(format('select public.push_abo_speichern(%L, %L, %L)', 'https://web.push.apple.com/k', 'x', :'s'), '22023', 'ungültiger p256dh');
select tests.fehler(format('select public.push_abo_speichern(%L, %L, %L)', 'https://web.push.apple.com/k', :'p', 'x y'), '22023', 'ungültiges auth');
select tests.fehler($$insert into public.push_abos (user_id, org_id, endpoint, p256dh, auth)
  values (auth.uid(), '90000000-0000-4000-8000-000000000001', 'https://evil.example.com', 'a', 'b')$$, '42501', 'direktes INSERT abgelehnt');
select tests.fehler($$select * from public.push_config$$, '42501', 'push_config nicht lesbar');
select tests.fehler($$update public.push_config set vapid_public = 'x'$$, '42501', 'push_config nicht änderbar');

-- nur eigene Abos sichtbar/löschbar
select tests.als('push_b');
select tests.ok((select count(*) = 0 from public.push_abos), 'fremde Abos unsichtbar');
select tests.ok(tests.zeilen('delete from public.push_abos') = 0, 'fremde Abos nicht löschbar');
select public.push_abo_loeschen('https://web.push.apple.com/QGx');
select tests.fehler(format('select public.push_abo_speichern(%L, %L, %L)', 'https://web.push.apple.com/QGx', repeat('C', 87), :'s'), '42501',
  'fremden Endpoint ohne dessen Schlüssel nicht übernehmbar');
select public.push_abo_speichern('https://fcm.googleapis.com/fcm/send/abc:def_-1', :'p', :'s');
select tests.ok((select count(*) = 1 from public.push_abos), 'selber Browser (gleiche Schlüssel): Abo wechselt zum neuen Benutzer');
select tests.als('push_a');
select tests.ok((select count(*) = 3 from public.push_abos), 'RPC-Löschen trifft nur eigene Abos');
select public.push_abo_loeschen('https://web.push.apple.com/QGx');
select tests.ok((select count(*) = 2 from public.push_abos), 'eigenes Abo per RPC gelöscht');

-- Obergrenze
select count(public.push_abo_speichern('https://web.push.apple.com/n' || i, :'p', :'s')) from generate_series(1, 15) i;
select tests.ok((select count(*) = 10 from public.push_abos), 'höchstens 10 Abos je Benutzer');
select tests.ok(exists (select 1 from public.push_abos where endpoint = 'https://web.push.apple.com/n15'), 'das neueste Abo bleibt');

-- ohne Mitgliedschaft
select tests.als('push_x');
select tests.fehler(format('select public.push_abo_speichern(%L, %L, %L)', 'https://web.push.apple.com/x', :'p', :'s'), '42501', 'ohne Mitgliedschaft abgelehnt');

-- Public Key: nur dieser
reset role;
update public.push_config set vapid_public = 'OEFFENTLICH', vapid_private = 'GEHEIM';
select tests.als('push_b');
select tests.ok(public.push_public_key() = 'OEFFENTLICH', 'push_public_key liefert nur den öffentlichen Schlüssel');

-- entferntes Mitglied verliert seine Abos
reset role;
delete from public.mitglieder where user_id = :'b';
select tests.ok(not exists (select 1 from public.push_abos where user_id = :'b'), 'Abos entfernter Mitglieder werden gelöscht');
delete from public.organisationen where id = '90000000-0000-4000-8000-000000000001';
update public.push_config set vapid_public = null, vapid_private = null;
