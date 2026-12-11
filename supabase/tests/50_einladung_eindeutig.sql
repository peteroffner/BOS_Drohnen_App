-- Einladung nur eindeutig einlösen (Schutz gegen Übernahme fremder Einladungen).
-- Szenario: Angreifer gründet eigene Org und lädt dieselbe E-Mail ein, für die eine
-- fremde Org eine Admin-Einladung offen hat. Beim Anlegen des Kontos darf KEINE der
-- beiden Einladungen automatisch eingelöst werden.
reset role;
select set_config('request.jwt.claims', '', false);
select tests.registrieren('opfer_admin', 'chef@ff-opfer.at');
select tests.als('opfer_admin');
select public.organisation_anlegen('FF Opfer', 'FF', null, null) as org_opfer \gset
insert into public.einladungen (org_id, email, rolle) values (:'org_opfer', 'neu@ff-opfer.at', 'admin');

reset role;
select tests.registrieren('boese', 'boese@angreifer.at');
select tests.als('boese');
select public.organisation_anlegen('Angreifer', 'Sonstige', null, null) as org_boese \gset
insert into public.einladungen (org_id, email, rolle) values (:'org_boese', 'NEU@ff-opfer.at', 'leser');

-- Konto für die E-Mail entsteht (wie Edge Function „Zugang anlegen“: bestätigt)
reset role;
select tests.registrieren('neu', 'neu@ff-opfer.at');
select tests.ok(not exists (select 1 from public.mitglieder where user_id = tests.uid('neu')),
                'mehrdeutige Einladungen (zwei Orgs): keine wird automatisch eingelöst');
select tests.ok((select count(*) from public.einladungen where email = 'neu@ff-opfer.at' and angenommen_am is null) = 2,
                'beide Einladungen bleiben offen');
select tests.als('neu');
select tests.ok(public.einladung_annehmen() is null, 'einladung_annehmen bei Mehrdeutigkeit -> null');

-- Angreifer zieht seine Einladung nicht zurück, Opfer-Admin löscht nichts: weiterhin nichts.
-- Löscht der Angreifer seine Einladung (bzw. der Opfer-Admin klärt), ist die Einladung eindeutig.
reset role;
delete from public.einladungen where org_id = :'org_boese';
select tests.als('neu');
select tests.ok(public.einladung_annehmen() = :'org_opfer', 'eindeutige Einladung wird eingelöst');

reset role;
select 'EINLADUNG-EINDEUTIG: Tests bestanden: ' || current_setting('tests.anzahl');
