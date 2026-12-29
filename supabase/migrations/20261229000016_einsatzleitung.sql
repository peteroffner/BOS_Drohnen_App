-- ============================================================================
-- Einsatzleitung (Stufe 1, eine Organisation): Lage, Teamstatus, Lageobjekte,
-- Aufträge, Lagetagebuch, Foto-Metadaten + privater Storage-Bucket lage-medien.
--
-- Rechte:
--   Lesen:   alle Mitglieder der eigenen Organisation
--   Anlegen: Lage nur admin/teamleiter
--   Führen:  admin/teamleiter ODER Einsatzleiter der Lage (jede Rolle)
--   Melden:  pilot/teamleiter/admin ODER Einsatzleiter der Lage
--
-- WICHTIG: Der Sync-Client schreibt per Upsert (INSERT … ON CONFLICT). Dabei
-- laufen INSERT-Trigger und INSERT-Policies auch für Änderungen an vorhandenen
-- Zeilen. Deshalb sind die Policies grob (Org + Führen/Melden) und die Trigger
-- unterscheiden "neu" von "vorhanden" über lage_zeile_vorhanden().
-- Lage-Tabellen VOR dem Ausrollen der App einspielen (sonst schlägt der Sync fehl).
-- ============================================================================

create table public.lagen (like public.piloten including defaults including constraints);
alter table public.lagen add primary key (id),
  add foreign key (org_id) references public.organisationen (id) on delete cascade;

-- Teamstatus: id = <lageId>_<einsatzId> (deterministisch, keine Doppel) -> text statt uuid
create table public.lage_teams (
  id          text primary key,
  org_id      uuid not null references public.organisationen (id) on delete cascade,
  data        jsonb not null,
  deleted     boolean not null default false,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now()
);

create table public.lage_objekte (like public.piloten including defaults including constraints);
alter table public.lage_objekte add primary key (id),
  add foreign key (org_id) references public.organisationen (id) on delete cascade;
create table public.auftraege (like public.piloten including defaults including constraints);
alter table public.auftraege add primary key (id),
  add foreign key (org_id) references public.organisationen (id) on delete cascade;
create table public.lage_tagebuch (like public.piloten including defaults including constraints);
alter table public.lage_tagebuch add primary key (id),
  add foreign key (org_id) references public.organisationen (id) on delete cascade;
create table public.lage_medien (like public.piloten including defaults including constraints);
alter table public.lage_medien add primary key (id),
  add foreign key (org_id) references public.organisationen (id) on delete cascade;

create index lagen_org_updated_idx         on public.lagen (org_id, updated_at);
create index lage_teams_org_updated_idx    on public.lage_teams (org_id, updated_at);
create index lage_objekte_org_updated_idx  on public.lage_objekte (org_id, updated_at);
create index auftraege_org_updated_idx     on public.auftraege (org_id, updated_at);
create index lage_tagebuch_org_updated_idx on public.lage_tagebuch (org_id, updated_at);
create index lage_medien_org_updated_idx   on public.lage_medien (org_id, updated_at);

-- ----------------------------------------------------------------------------
-- Hilfsfunktionen (security definer, fester search_path). Alle sind auf die
-- eigene Organisation beschränkt und verraten nichts über fremde Daten.
-- ----------------------------------------------------------------------------
create function public.lage_darf_fuehren(p_lage_id text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.lagen l
     where l.id::text = p_lage_id
       and l.org_id = public.meine_org()
       and (public.meine_rolle() in ('admin', 'teamleiter')
            or l.data -> 'einsatzleiter' ->> 'userId' = auth.uid()::text))
$$;

create function public.lage_darf_melden(p_lage_id text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.lagen l
     where l.id::text = p_lage_id
       and l.org_id = public.meine_org()
       and (public.meine_rolle() in ('admin', 'teamleiter', 'pilot')
            or l.data -> 'einsatzleiter' ->> 'userId' = auth.uid()::text))
$$;

create function public.lage_ist_aktiv(p_lage_id text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.lagen l
     where l.id::text = p_lage_id and l.org_id = public.meine_org()
       and not l.deleted and l.data ->> 'status' = 'aktiv')
$$;

-- Freischaltung für Melde-Vorgänge: Modul offen und lage.melden nicht entzogen
-- (oder der Benutzer darf führen und lage.fuehren ist nicht entzogen).
create function public.lage_melden_frei(p_lage_id text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select not public.modul_entzogen('modul.einsatzleitung')
     and (not public.modul_entzogen('lage.melden')
          or (public.lage_darf_fuehren(p_lage_id) and not public.modul_entzogen('lage.fuehren')))
$$;

create function public.lage_zeile_vorhanden(p_tabelle text, p_id text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case p_tabelle
    when 'lagen'         then exists (select 1 from public.lagen t         where t.id::text = p_id and t.org_id = public.meine_org())
    when 'lage_teams'    then exists (select 1 from public.lage_teams t    where t.id = p_id       and t.org_id = public.meine_org())
    when 'lage_objekte'  then exists (select 1 from public.lage_objekte t  where t.id::text = p_id and t.org_id = public.meine_org())
    when 'auftraege'     then exists (select 1 from public.auftraege t     where t.id::text = p_id and t.org_id = public.meine_org())
    when 'lage_tagebuch' then exists (select 1 from public.lage_tagebuch t where t.id::text = p_id and t.org_id = public.meine_org())
    when 'lage_medien'   then exists (select 1 from public.lage_medien t   where t.id::text = p_id and t.org_id = public.meine_org())
    else false
  end
$$;

-- ----------------------------------------------------------------------------
-- Wertprüfungen
-- ----------------------------------------------------------------------------
create function public.lage_zeit(p text) returns timestamptz
language plpgsql stable set search_path = ''
as $$
begin
  return p::timestamptz;
exception when others then
  return null;
end $$;

create function public.lage_punkt_gueltig(p jsonb) returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(
    case when jsonb_typeof(p -> 'lat') = 'number' and jsonb_typeof(p -> 'lng') = 'number'
         then (p ->> 'lat')::numeric between -90 and 90 and (p ->> 'lng')::numeric between -180 and 180
    end, false)
$$;

-- Text vorhanden (optional) und höchstens p_max Zeichen; p_pflicht: nicht leer
create function public.lage_text_ok(p jsonb, p_max int, p_pflicht boolean default false) returns boolean
language sql immutable set search_path = ''
as $$
  select case
    when p is null or p = 'null'::jsonb then not p_pflicht
    when jsonb_typeof(p) <> 'string' then false
    else char_length(p #>> '{}') <= p_max and (not p_pflicht or btrim(p #>> '{}') <> '')
  end
$$;

-- ----------------------------------------------------------------------------
-- Schutz-Trigger (Zustände, unveränderliche Felder, Inhaltsprüfung)
-- ----------------------------------------------------------------------------
create function public.tg_lage_schutz() returns trigger
language plpgsql set search_path = ''
as $$
declare
  d        jsonb := new.data;
  o        jsonb;
  v_lage   text;
  v_el     jsonb;
  v_alt    jsonb;
  v_neu    jsonb;
  v_zeit   timestamptz;
  v_ende   timestamptz;
  v_uid    uuid := auth.uid();
  v_fuehren boolean;
  i        int;
begin
  -- Server-Jobs/Migrationen (service_role ohne Benutzer): keine Prüfung
  if v_uid is null then
    return new;
  end if;
  -- Upsert auf eine vorhandene Zeile: geprüft wird im UPDATE-Durchlauf
  if tg_op = 'INSERT' and public.lage_zeile_vorhanden(tg_table_name, new.id::text) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    o := old.data;
    -- unveränderte Wiederholung (Push erneut gesendet) ist unschädlich
    if new.data = old.data and new.deleted = old.deleted then
      return new;
    end if;
  end if;
  if pg_column_size(d) > 65536 then
    raise exception 'Datensatz zu groß' using errcode = '23514';
  end if;

  -- ------------------------------------------------------------ Lage
  if tg_table_name = 'lagen' then
    if tg_op = 'UPDATE' then
      if new.deleted is distinct from old.deleted and public.meine_rolle() is distinct from 'admin' then
        raise exception 'Lagen kann nur ein Administrator löschen' using errcode = '42501';
      end if;
      if o ->> 'status' = 'beendet' or old.deleted then
        if public.meine_rolle() is distinct from 'admin' or not (d ->> 'status' = 'aktiv' or new.deleted) then
          raise exception 'Die Lage ist beendet – nur ein Administrator kann sie wieder aktivieren' using errcode = '42501';
        end if;
      end if;
    elsif d ->> 'status' is distinct from 'aktiv' or new.deleted then
      raise exception 'Neue Lagen müssen aktiv sein' using errcode = '23514';
    end if;
    if coalesce(d ->> 'status', '') not in ('aktiv', 'beendet')
       or not public.lage_text_ok(d -> 'name', 200, true)
       or not public.lage_text_ok(d -> 'ort', 200)
       or not public.lage_text_ok(d -> 'notiz', 4000)
       or public.lage_zeit(d ->> 'beginn') is null
       or (d -> 'mittelpunkt' is not null and not public.lage_punkt_gueltig(d -> 'mittelpunkt'))
       or jsonb_typeof(d -> 'einsatzleiter') is distinct from 'object'
       or not public.lage_text_ok(d -> 'einsatzleiter' -> 'name', 200, true) then
      raise exception 'Ungültige Lage' using errcode = '23514';
    end if;
    if d ->> 'status' = 'beendet' then
      v_ende := public.lage_zeit(d ->> 'ende');
      if v_ende is null or v_ende > now() + interval '5 minutes' then
        raise exception 'Beendete Lage braucht einen gültigen Endzeitpunkt' using errcode = '23514';
      end if;
    end if;
    -- Einsatzleiter-Konto muss zur Organisation gehören (nur bei Neuanlage/Wechsel prüfen)
    if d -> 'einsatzleiter' ->> 'userId' is not null
       and (tg_op = 'INSERT' or d -> 'einsatzleiter' ->> 'userId' is distinct from o -> 'einsatzleiter' ->> 'userId')
       and not exists (select 1 from public.mitglieder m
                        where m.org_id = new.org_id and m.user_id::text = d -> 'einsatzleiter' ->> 'userId') then
      raise exception 'Der Einsatzleiter gehört nicht zur Organisation' using errcode = '42501';
    end if;
    return new;
  end if;

  -- ------------------------------------------------------------ alle Kind-Tabellen
  v_lage := d ->> 'lageId';
  if v_lage is null then
    raise exception 'lageId fehlt' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and v_lage is distinct from o ->> 'lageId' then
    raise exception 'lageId ist unveränderlich' using errcode = '42501';
  end if;
  if not exists (select 1 from public.lagen l where l.id::text = v_lage and l.org_id = new.org_id) then
    raise exception 'Lage nicht gefunden' using errcode = '42501';
  end if;
  if not public.lage_ist_aktiv(v_lage) then
    -- Ausnahme Tagebuch: offline erfasste Einträge aus der Zeit VOR dem Ende,
    -- nachgereicht innerhalb von 24 Stunden nach dem Ende
    v_ende := (select public.lage_zeit(l.data ->> 'ende') from public.lagen l
                where l.id::text = v_lage and not l.deleted and l.data ->> 'status' = 'beendet');
    if not (tg_table_name = 'lage_tagebuch' and tg_op = 'INSERT' and v_ende is not null
            and now() <= v_ende + interval '24 hours'
            and coalesce(public.lage_zeit(d ->> 'zeit') <= v_ende, false)) then
      raise exception 'Die Lage ist beendet' using errcode = '42501';
    end if;
  end if;
  v_fuehren := public.lage_darf_fuehren(v_lage);

  -- ------------------------------------------------------------ Teamstatus
  if tg_table_name = 'lage_teams' then
    if new.deleted and not v_fuehren then
      raise exception 'Teams entfernt nur die Einsatzleitung' using errcode = '42501';
    end if;
    if new.id is distinct from v_lage || '_' || coalesce(d ->> 'einsatzId', '') then
      raise exception 'id muss <lageId>_<einsatzId> sein' using errcode = '23514';
    end if;
    if not exists (select 1 from public.einsaetze e where e.id::text = d ->> 'einsatzId' and e.org_id = new.org_id) then
      raise exception 'Einsatz nicht gefunden' using errcode = '23514';
    end if;
    if coalesce(d ->> 'status', '') not in ('bereit', 'fliegt', 'landet', 'akku', 'pause', 'abgemeldet')
       or not public.lage_text_ok(d -> 'teamName', 100)
       or (d -> 'position' is not null and not public.lage_punkt_gueltig(d -> 'position')) then
      raise exception 'Ungültiger Teamstatus' using errcode = '23514';
    end if;
    if d ->> 'aktualisiertVon' is not null and d ->> 'aktualisiertVon' <> v_uid::text then
      raise exception 'aktualisiertVon muss der angemeldete Benutzer sein' using errcode = '42501';
    end if;

  -- ------------------------------------------------------------ Lageobjekte
  elsif tg_table_name = 'lage_objekte' then
    if coalesce(d ->> 'art', '') not in ('poi', 'gefahr', 'sperrzone', 'suchgebiet', 'startpunkt', 'befund')
       or not public.lage_text_ok(d -> 'name', 200, true)
       or not public.lage_text_ok(d -> 'notiz', 4000)
       or (d ->> 'farbe' is not null and d ->> 'farbe' !~ '^#[0-9a-fA-F]{6}$') then
      raise exception 'Ungültiges Lageobjekt' using errcode = '23514';
    end if;
    if d -> 'mediumIds' is not null
       and (jsonb_typeof(d -> 'mediumIds') <> 'array' or jsonb_array_length(d -> 'mediumIds') > 50) then
      raise exception 'Ungültige Fotoliste' using errcode = '23514';
    end if;
    if d -> 'geometrie' ->> 'typ' = 'punkt' then
      if not public.lage_punkt_gueltig(d -> 'geometrie') then
        raise exception 'Ungültige Koordinaten' using errcode = '23514';
      end if;
    elsif d -> 'geometrie' ->> 'typ' = 'polygon' then
      if jsonb_typeof(d -> 'geometrie' -> 'punkte') is distinct from 'array' then
        raise exception 'Polygon ohne Punkte' using errcode = '23514';
      end if;
      if jsonb_array_length(d -> 'geometrie' -> 'punkte') not between 3 and 200
         or exists (select 1 from jsonb_array_elements(d -> 'geometrie' -> 'punkte') p
                     where not public.lage_punkt_gueltig(p.value)) then
        raise exception 'Polygon: 3 bis 200 gültige Punkte' using errcode = '23514';
      end if;
    else
      raise exception 'Unbekannte Geometrie' using errcode = '23514';
    end if;
    if not v_fuehren then
      if d ->> 'art' <> 'befund' or new.deleted
         or (tg_op = 'UPDATE' and (o ->> 'art' <> 'befund' or old.created_by is distinct from v_uid or old.deleted)) then
        raise exception 'Nur die Einsatzleitung darf dieses Objekt ändern' using errcode = '42501';
      end if;
    end if;

  -- ------------------------------------------------------------ Aufträge
  elsif tg_table_name = 'auftraege' then
    v_neu := coalesce(d -> 'statusVerlauf', '[]'::jsonb);
    v_alt := case when tg_op = 'UPDATE' then coalesce(o -> 'statusVerlauf', '[]'::jsonb) else '[]'::jsonb end;
    if coalesce(d ->> 'art', '') not in ('suche', 'erkundung', 'waermebild', 'dokumentation', 'sonstiges')
       or coalesce(d ->> 'prioritaet', '') not in ('normal', 'hoch', 'dringend')
       or coalesce(d ->> 'status', '') not in ('offen', 'in_arbeit', 'erledigt', 'abgebrochen')
       or not public.lage_text_ok(d -> 'hinweise', 2000)
       or not public.lage_text_ok(d -> 'erteiltVon', 200, true)
       or jsonb_typeof(v_neu) <> 'array' then
      raise exception 'Ungültiger Auftrag' using errcode = '23514';
    end if;
    if d ->> 'einsatzId' is not null
       and (tg_op = 'INSERT' or d ->> 'einsatzId' is distinct from o ->> 'einsatzId')
       and not exists (select 1 from public.einsaetze e where e.id::text = d ->> 'einsatzId' and e.org_id = new.org_id) then
      raise exception 'Einsatz nicht gefunden' using errcode = '23514';
    end if;
    if not v_fuehren then
      if tg_op = 'INSERT' then
        raise exception 'Aufträge erteilt nur die Einsatzleitung' using errcode = '42501';
      end if;
      if (d - 'status' - 'statusVerlauf') is distinct from (o - 'status' - 'statusVerlauf') or new.deleted <> old.deleted then
        raise exception 'Nur der Status eines Auftrags darf gemeldet werden' using errcode = '42501';
      end if;
    end if;
    -- Statusverlauf: nur anhängen, neue Einträge nur im eigenen Namen
    if jsonb_array_length(v_neu) < jsonb_array_length(v_alt) or jsonb_array_length(v_neu) > 500 then
      raise exception 'Statusverlauf ungültig' using errcode = '42501';
    end if;
    for i in 0 .. jsonb_array_length(v_neu) - 1 loop
      v_el := v_neu -> i;
      if i < jsonb_array_length(v_alt) then
        if v_el is distinct from v_alt -> i then
          raise exception 'Statusverlauf ist unveränderlich' using errcode = '42501';
        end if;
      elsif v_el ->> 'userId' is distinct from v_uid::text
            or coalesce(v_el ->> 'status', '') not in ('offen', 'in_arbeit', 'erledigt', 'abgebrochen')
            or not public.lage_text_ok(v_el -> 'von', 200, true)
            or public.lage_zeit(v_el ->> 'zeit') is null
            or public.lage_zeit(v_el ->> 'zeit') > now() + interval '5 minutes' then
        raise exception 'Ungültiger Eintrag im Statusverlauf' using errcode = '42501';
      end if;
    end loop;
    if tg_op = 'UPDATE' and d ->> 'status' is distinct from o ->> 'status'
       and (jsonb_array_length(v_neu) = jsonb_array_length(v_alt) or v_neu -> -1 ->> 'status' is distinct from d ->> 'status') then
      raise exception 'Statuswechsel ohne Eintrag im Statusverlauf' using errcode = '42501';
    end if;

  -- ------------------------------------------------------------ Tagebuch (nur INSERT)
  elsif tg_table_name = 'lage_tagebuch' then
    v_zeit := public.lage_zeit(d ->> 'zeit');
    if d ->> 'userId' is distinct from v_uid::text then
      raise exception 'userId muss der angemeldete Benutzer sein' using errcode = '42501';
    end if;
    if new.deleted or v_zeit is null or v_zeit > now() + interval '5 minutes' then
      raise exception 'Tagebuch: Zeitpunkt ungültig' using errcode = '42501';
    end if;
    if coalesce(d ->> 'art', '') not in ('eintrag', 'status', 'auftrag', 'befund', 'system')
       or not public.lage_text_ok(d -> 'text', 2000, true)
       or not public.lage_text_ok(d -> 'autor', 200, true) then
      raise exception 'Ungültiger Tagebuch-Eintrag' using errcode = '23514';
    end if;
    -- Autorenname kommt vom Server (kein Unterschieben fremder Namen)
    new.data := jsonb_set(new.data, '{autor}', to_jsonb(coalesce(
      (select nullif(btrim(m.anzeigename), '') from public.mitglieder m where m.user_id = v_uid),
      d ->> 'autor')));

  -- ------------------------------------------------------------ Foto-Metadaten
  elsif tg_table_name = 'lage_medien' then
    if tg_op = 'INSERT' then
      -- Pfad exakt <org>/<lage>/<id>.<ext>: der Löschjob arbeitet mit Server-Rechten
      if coalesce(d ->> 'pfad', '') !~ ('^' || new.org_id::text || '/' || v_lage || '/' || new.id::text || '\.(jpg|png|webp)$') then
        raise exception 'Ungültiger Speicherpfad' using errcode = '42501';
      end if;
      v_zeit := public.lage_zeit(d ->> 'erstelltAm');
      v_ende := public.lage_zeit(d ->> 'loeschenAb');
      if v_zeit is null or v_ende is null or v_zeit > now() + interval '5 minutes'
         or v_ende > least(v_zeit, now()) + interval '7 days 5 minutes' then
        raise exception 'Fotos müssen spätestens nach 7 Tagen gelöscht werden' using errcode = '42501';
      end if;
      if coalesce(d ->> 'mime', '') not in ('image/jpeg', 'image/png', 'image/webp')
         or jsonb_typeof(d -> 'groesse') is distinct from 'number'
         or (d ->> 'groesse')::numeric not between 1 and 10485760 then
        raise exception 'Ungültige Foto-Daten' using errcode = '23514';
      end if;
    else
      if (d - 'objektId') is distinct from (o - 'objektId') then
        raise exception 'Foto-Daten sind unveränderlich' using errcode = '42501';
      end if;
      if not v_fuehren and (new.deleted <> old.deleted or old.created_by is distinct from v_uid) then
        raise exception 'Nur die Einsatzleitung darf dieses Foto ändern' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end $$;

-- Tagebuch ist append-only – gilt für ALLE Rollen (auch service_role)
create function public.tg_lage_tagebuch_unveraenderlich() returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'Das Lagetagebuch ist unveränderlich' using errcode = '42501';
end $$;

-- ----------------------------------------------------------------------------
-- Freischaltungen: tg_modul_schreibschutz um die Lage-Tabellen erweitert
-- (bisherige Zweige unverändert aus 20261229000015_freischaltungen.sql)
-- ----------------------------------------------------------------------------
create or replace function public.tg_modul_schreibschutz() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_modul text;
  v_label text;
  v_aktion text;
  v_ok boolean;
begin
  -- nur angemeldete Benutzer betroffen (service_role/Migrationen: auth.uid() ist null)
  if auth.uid() is null then
    return new;
  end if;

  v_modul := case tg_table_name
    when 'einsaetze'     then 'modul.einsaetze'
    when 'piloten'       then 'modul.piloten'
    when 'geraete'       then 'modul.geraete'
    when 'wartungen'     then 'modul.geraete'
    when 'maengel'       then 'modul.geraete'
    when 'ausleihen'     then 'modul.geraete'
    when 'reservierungen' then 'modul.kalender'
    when 'termine'       then 'modul.kalender'
    when 'lagen'         then 'modul.einsatzleitung'
    when 'lage_teams'    then 'modul.einsatzleitung'
    when 'lage_objekte'  then 'modul.einsatzleitung'
    when 'auftraege'     then 'modul.einsatzleitung'
    when 'lage_tagebuch' then 'modul.einsatzleitung'
    when 'lage_medien'   then 'modul.einsatzleitung'
  end;
  v_label := case v_modul
    when 'modul.einsaetze' then 'Einsätze'
    when 'modul.piloten'   then 'Piloten'
    when 'modul.geraete'   then 'Geräte'
    when 'modul.kalender'  then 'Kalender'
    when 'modul.einsatzleitung' then 'Einsatzleitung'
  end;
  if v_modul is not null and public.modul_entzogen(v_modul) then
    raise exception 'Das Modul „%“ ist für Sie gesperrt', v_label using errcode = '42501';
  end if;

  -- Funktionen (nur, wo die Aktion am Schreibvorgang eindeutig erkennbar ist)
  v_aktion := null;
  case tg_table_name
    when 'termine' then
      v_aktion := 'termin.verwalten';
    when 'reservierungen' then
      -- Nicht-Admins schreiben hier nur Anträge/Stornos; entscheiden/ausgeben ist Admin-only
      v_aktion := 'reservierung.beantragen';
    when 'wartungen' then
      v_aktion := 'wartung.durchfuehren';
    when 'ausleihen' then
      v_aktion := 'geraet.verleihen';
    when 'maengel' then
      if tg_op = 'INSERT' then v_aktion := 'mangel.anlegen'; end if;
    when 'einsaetze' then
      -- Neuanlage (ein Upsert auf eine vorhandene Zeile zählt als Änderung)
      if tg_op = 'INSERT' and not exists (select 1 from public.einsaetze e where e.id = new.id) then
        v_aktion := 'einsatz.anlegen';
      end if;
    when 'piloten' then
      if tg_op = 'INSERT' and not exists (select 1 from public.piloten p where p.id = new.id) then
        v_aktion := 'pilot.verwalten';
      elsif new.id is not distinct from public.mein_pilot() then
        -- eigener Datensatz: eigene Stammdaten ODER (Admin/Sachbearbeiter) Verwaltung
        v_ok := not public.modul_entzogen('pilot.eigene_stammdaten')
             or (public.meine_rolle() in ('admin', 'teamleiter') and not public.modul_entzogen('pilot.verwalten'));
        if not v_ok then
          raise exception 'Die Funktion „eigene Stammdaten bearbeiten“ ist für Sie gesperrt' using errcode = '42501';
        end if;
      else
        v_aktion := 'pilot.verwalten';
      end if;
    when 'lagen', 'lage_teams', 'lage_objekte', 'auftraege', 'lage_tagebuch', 'lage_medien' then
      -- Upsert auf vorhandene Zeile: geprüft wird im UPDATE-Durchlauf
      if tg_op = 'INSERT' and public.lage_zeile_vorhanden(tg_table_name, new.id::text) then
        return new;
      end if;
      if tg_table_name = 'lagen' then
        v_aktion := case when tg_op = 'INSERT' then 'lage.anlegen' else 'lage.fuehren' end;
      elsif tg_table_name = 'lage_objekte' and new.data ->> 'art' is distinct from 'befund' then
        v_aktion := 'lage.fuehren';
      elsif tg_table_name = 'auftraege' and tg_op = 'INSERT' then
        v_aktion := 'lage.fuehren';
      elsif tg_table_name = 'auftraege' then
        -- (old nur im UPDATE-Zweig ansprechen)
        if (new.data - 'status' - 'statusVerlauf') is distinct from (old.data - 'status' - 'statusVerlauf')
           or new.deleted <> old.deleted then
          v_aktion := 'lage.fuehren';
        end if;
      end if;
      if v_aktion is null and not public.lage_melden_frei(new.data ->> 'lageId') then
        v_aktion := 'lage.melden';
        raise exception 'Die Funktion „%“ ist für Sie gesperrt', v_aktion using errcode = '42501';
      end if;
    else
      null;
  end case;
  if v_aktion is not null and public.modul_entzogen(v_aktion) then
    raise exception 'Die Funktion „%“ ist für Sie gesperrt', v_aktion using errcode = '42501';
  end if;
  return new;
end $$;

-- ----------------------------------------------------------------------------
-- Trigger (Reihenfolge alphabetisch: a_dokument, a_modul_sperre, b_…)
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['lagen', 'lage_teams', 'lage_objekte', 'auftraege', 'lage_tagebuch', 'lage_medien'] loop
    execute format('create trigger a_dokument before insert or update on public.%I for each row execute function public.tg_dokument()', t);
    execute format('create trigger a_modul_sperre before insert or update on public.%I for each row execute function public.tg_modul_schreibschutz()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy lesen on public.%I for select to authenticated using (org_id = (select public.meine_org()))', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

create trigger b_lage_schutz before insert or update on public.lagen        for each row execute function public.tg_lage_schutz();
create trigger b_lage_schutz before insert or update on public.lage_teams   for each row execute function public.tg_lage_schutz();
create trigger b_lage_schutz before insert or update on public.lage_objekte for each row execute function public.tg_lage_schutz();
create trigger b_lage_schutz before insert or update on public.auftraege    for each row execute function public.tg_lage_schutz();
create trigger b_lage_schutz before insert           on public.lage_tagebuch for each row execute function public.tg_lage_schutz();
create trigger b_lage_schutz before insert or update on public.lage_medien  for each row execute function public.tg_lage_schutz();
create trigger b_unveraenderlich before update on public.lage_tagebuch
  for each row execute function public.tg_lage_tagebuch_unveraenderlich();

-- ----------------------------------------------------------------------------
-- Policies (lage_darf_* sehen beim UPDATE den ALTEN Stand der Lage)
-- ----------------------------------------------------------------------------
create policy anlegen on public.lagen for insert to authenticated
  with check (org_id = (select public.meine_org())
              and ((select public.meine_rolle()) in ('admin', 'teamleiter') or public.lage_darf_fuehren(id::text)));
create policy aendern on public.lagen for update to authenticated
  using      (org_id = (select public.meine_org()) and public.lage_darf_fuehren(id::text))
  with check (org_id = (select public.meine_org()) and public.lage_darf_fuehren(id::text));

create policy anlegen on public.lage_teams for insert to authenticated
  with check (org_id = (select public.meine_org()) and public.lage_darf_melden(data ->> 'lageId'));
create policy aendern on public.lage_teams for update to authenticated
  using      (org_id = (select public.meine_org()) and public.lage_darf_melden(data ->> 'lageId'))
  with check (org_id = (select public.meine_org()) and public.lage_darf_melden(data ->> 'lageId'));

create policy anlegen on public.lage_objekte for insert to authenticated
  with check (org_id = (select public.meine_org())
              and (public.lage_darf_fuehren(data ->> 'lageId')
                   or (data ->> 'art' = 'befund' and public.lage_darf_melden(data ->> 'lageId'))));
create policy aendern on public.lage_objekte for update to authenticated
  using (org_id = (select public.meine_org())
         and (public.lage_darf_fuehren(data ->> 'lageId')
              or (created_by = auth.uid() and data ->> 'art' = 'befund' and public.lage_darf_melden(data ->> 'lageId'))))
  with check (org_id = (select public.meine_org())
         and (public.lage_darf_fuehren(data ->> 'lageId')
              or (data ->> 'art' = 'befund' and public.lage_darf_melden(data ->> 'lageId'))));

create policy anlegen on public.auftraege for insert to authenticated
  with check (org_id = (select public.meine_org())
              and (public.lage_darf_fuehren(data ->> 'lageId')
                   or (public.lage_darf_melden(data ->> 'lageId') and public.lage_zeile_vorhanden('auftraege', id::text))));
create policy aendern on public.auftraege for update to authenticated
  using      (org_id = (select public.meine_org()) and public.lage_darf_melden(data ->> 'lageId'))
  with check (org_id = (select public.meine_org()) and public.lage_darf_melden(data ->> 'lageId'));

-- Tagebuch: nur INSERT (kein UPDATE-Grant, keine UPDATE-Policy)
create policy anlegen on public.lage_tagebuch for insert to authenticated
  with check (org_id = (select public.meine_org()) and data ->> 'userId' = auth.uid()::text and not deleted
              and public.lage_darf_melden(data ->> 'lageId'));

create policy anlegen on public.lage_medien for insert to authenticated
  with check (org_id = (select public.meine_org()) and public.lage_darf_melden(data ->> 'lageId'));
create policy aendern on public.lage_medien for update to authenticated
  using      (org_id = (select public.meine_org())
              and (public.lage_darf_fuehren(data ->> 'lageId')
                   or (created_by = auth.uid() and public.lage_darf_melden(data ->> 'lageId'))))
  with check (org_id = (select public.meine_org()) and public.lage_darf_melden(data ->> 'lageId'));

grant select, insert, update on public.lagen, public.lage_teams, public.lage_objekte,
                                public.auftraege, public.lage_medien to authenticated;
grant select, insert on public.lage_tagebuch to authenticated;

revoke execute on function
  public.lage_darf_fuehren(text), public.lage_darf_melden(text), public.lage_ist_aktiv(text),
  public.lage_melden_frei(text), public.lage_zeile_vorhanden(text, text), public.lage_zeit(text),
  public.lage_punkt_gueltig(jsonb), public.lage_text_ok(jsonb, int, boolean),
  public.tg_lage_schutz(), public.tg_lage_tagebuch_unveraenderlich()
  from public, anon, authenticated;
grant execute on function
  public.lage_darf_fuehren(text), public.lage_darf_melden(text), public.lage_ist_aktiv(text),
  public.lage_melden_frei(text), public.lage_zeile_vorhanden(text, text), public.lage_zeit(text),
  public.lage_punkt_gueltig(jsonb), public.lage_text_ok(jsonb, int, boolean)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Realtime
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['lagen', 'lage_teams', 'lage_objekte', 'auftraege', 'lage_tagebuch', 'lage_medien'] loop
      if not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Storage: privater Bucket lage-medien, Pfad <org_id>/<lage_id>/<uuid>.jpg|png|webp
-- (nur wenn das Storage-Schema existiert; kein UPDATE = kein Überschreiben)
-- ----------------------------------------------------------------------------
do $do$
begin
  if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then
    raise notice 'Storage-Schema fehlt – Bucket/Policies für lage-medien übersprungen';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('lage-medien', 'lage-medien', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  execute $p$
    create policy lage_medien_lesen on storage.objects for select to authenticated
      using (bucket_id = 'lage-medien'
             and (storage.foldername(name))[1] = (select public.meine_org())::text
             and public.lage_darf_melden((storage.foldername(name))[2]))
  $p$;
  execute $p$
    create policy lage_medien_hochladen on storage.objects for insert to authenticated
      with check (bucket_id = 'lage-medien'
             and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
             and (storage.foldername(name))[1] = (select public.meine_org())::text
             and public.lage_darf_melden((storage.foldername(name))[2])
             and public.lage_ist_aktiv((storage.foldername(name))[2])
             and public.lage_melden_frei((storage.foldername(name))[2]))
  $p$;
  execute $p$
    create policy lage_medien_loeschen on storage.objects for delete to authenticated
      using (bucket_id = 'lage-medien'
             and (storage.foldername(name))[1] = (select public.meine_org())::text
             and public.lage_darf_fuehren((storage.foldername(name))[2])
             and not public.modul_entzogen('modul.einsatzleitung')
             and not public.modul_entzogen('lage.fuehren'))
  $p$;
end $do$;
