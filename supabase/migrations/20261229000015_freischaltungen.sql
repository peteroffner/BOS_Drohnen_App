-- ============================================================================
-- Freischaltungen: Der Administrator kann pro Benutzer Module (Seiten) und
-- Funktionen ENTZIEHEN. Die Rolle bleibt die Obergrenze – es wird nie mehr
-- erlaubt als die Rolle, nur weniger. Administratoren sind nicht einschränkbar.
--
-- Speicherung: mitglieder.entzogen = Liste entzogener Schlüssel
--   'modul.<name>'   (z. B. modul.einsaetze, modul.geraete)
--   '<bereich>.<aktion>' bzw. 'export' (Aktionsschlüssel aus src/lib/rechte.ts)
-- Ändern nur über die RPC mitglied_entzogen_setzen (kein direktes UPDATE:
-- die Spalte steht NICHT in "grant update (...)" auf mitglieder).
-- Durchsetzung auf dem Server: Trigger a_modul_sperre auf den Dokument-Tabellen
-- (Schreiben gesperrt, Lesen bleibt erlaubt – Daten werden für Verweise gebraucht).
-- ============================================================================

alter table public.mitglieder add column entzogen text[] not null default '{}';

-- Sicherheitsnetz: nur Schlüssel im erwarteten Format, höchstens 100 Einträge
alter table public.mitglieder add constraint mitglieder_entzogen_format check (
  cardinality(entzogen) <= 100
  and array_position(entzogen, null) is null
  and (cardinality(entzogen) = 0 or array_to_string(entzogen, ',') ~ '^[a-z_.,]+$')
);

-- ----------------------------------------------------------------------------
-- Ist der Schlüssel (Modul oder Aktion) für den angemeldeten Benutzer entzogen?
-- Administratoren: nie.
-- ----------------------------------------------------------------------------
create function public.modul_entzogen(p_modul text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select p_modul = any (m.entzogen)
       from public.mitglieder m
      where m.user_id = auth.uid() and m.rolle <> 'admin'),
    false)
$$;

-- ----------------------------------------------------------------------------
-- Beim Hochstufen zum Administrator: Freischaltungen zurücksetzen
-- (tg_mitglied_schutz aus der Init-Migration, ergänzt um diese Regel)
-- ----------------------------------------------------------------------------
create or replace function public.tg_mitglied_schutz() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.org_id <> old.org_id or new.user_id <> old.user_id then
      raise exception 'org_id/user_id sind unveränderlich' using errcode = '42501';
    end if;
    if new.pilot_id is not null and not exists (
         select 1 from public.piloten p where p.id = new.pilot_id and p.org_id = new.org_id) then
      raise exception 'Pilot gehört nicht zur Organisation' using errcode = '23514';
    end if;
    -- Administratoren haben keine Einschränkungen
    if new.rolle = 'admin' and old.rolle <> 'admin' then
      new.entzogen := '{}';
    end if;
  end if;

  if old.rolle = 'admin' and (tg_op = 'DELETE' or new.rolle <> 'admin') then
    -- Org wird gelöscht bzw. Benutzer-Konto wird gelöscht (Kaskade): erlaubt
    if not exists (select 1 from public.organisationen o where o.id = old.org_id)
       or not exists (select 1 from auth.users u where u.id = old.user_id) then
      return case when tg_op = 'DELETE' then old else new end;
    end if;
    -- serialisiert gleichzeitige Änderungen je Organisation
    perform 1 from public.organisationen o where o.id = old.org_id for update;
    if not exists (select 1 from public.mitglieder m
                   where m.org_id = old.org_id and m.rolle = 'admin' and m.user_id <> old.user_id) then
      raise exception 'Der letzte Administrator kann nicht entfernt oder herabgestuft werden' using errcode = '42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- ----------------------------------------------------------------------------
-- RPC: Freischaltungen eines Mitglieds setzen (nur Administrator der gleichen Org)
-- ----------------------------------------------------------------------------
create function public.mitglied_entzogen_setzen(p_user_id uuid, p_entzogen text[]) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_neu  text[];
  v_ziel public.rolle;
begin
  if auth.uid() is null or public.meine_rolle() is distinct from 'admin' then
    raise exception 'Nur Administratoren dürfen Freischaltungen ändern' using errcode = '42501';
  end if;
  p_entzogen := coalesce(p_entzogen, '{}');
  if cardinality(p_entzogen) > 100 then
    raise exception 'Zu viele Einträge (höchstens 100)' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_entzogen) k
              where k is null or length(k) > 60 or k !~ '^([a-z]+\.)?[a-z_]+$') then
    raise exception 'Ungültiger Schlüssel in der Liste der Freischaltungen' using errcode = '22023';
  end if;
  v_neu := coalesce(array(select distinct k from unnest(p_entzogen) k order by k), '{}');

  select m.rolle into v_ziel from public.mitglieder m
   where m.user_id = p_user_id and m.org_id = public.meine_org();
  if not found then
    raise exception 'Mitglied nicht gefunden' using errcode = '42501';
  end if;
  if v_ziel = 'admin' then
    raise exception 'Administratoren können nicht eingeschränkt werden' using errcode = '42501';
  end if;

  update public.mitglieder set entzogen = v_neu
   where user_id = p_user_id and org_id = public.meine_org();
end $$;

-- ----------------------------------------------------------------------------
-- Trigger: gesperrte Module/Funktionen blockieren das SCHREIBEN (Lesen bleibt)
-- ----------------------------------------------------------------------------
create function public.tg_modul_schreibschutz() returns trigger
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
  end;
  v_label := case v_modul
    when 'modul.einsaetze' then 'Einsätze'
    when 'modul.piloten'   then 'Piloten'
    when 'modul.geraete'   then 'Geräte'
    when 'modul.kalender'  then 'Kalender'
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
    else
      null;
  end case;
  if v_aktion is not null and public.modul_entzogen(v_aktion) then
    raise exception 'Die Funktion „%“ ist für Sie gesperrt', v_aktion using errcode = '42501';
  end if;
  return new;
end $$;

create trigger a_modul_sperre before insert or update on public.piloten         for each row execute function public.tg_modul_schreibschutz();
create trigger a_modul_sperre before insert or update on public.geraete         for each row execute function public.tg_modul_schreibschutz();
create trigger a_modul_sperre before insert or update on public.einsaetze       for each row execute function public.tg_modul_schreibschutz();
create trigger a_modul_sperre before insert or update on public.wartungen       for each row execute function public.tg_modul_schreibschutz();
create trigger a_modul_sperre before insert or update on public.maengel         for each row execute function public.tg_modul_schreibschutz();
create trigger a_modul_sperre before insert or update on public.ausleihen       for each row execute function public.tg_modul_schreibschutz();
create trigger a_modul_sperre before insert or update on public.reservierungen  for each row execute function public.tg_modul_schreibschutz();
create trigger a_modul_sperre before insert or update on public.termine         for each row execute function public.tg_modul_schreibschutz();

-- ----------------------------------------------------------------------------
-- Rechte: Spalte entzogen NICHT per UPDATE durch Clients (Spalten-Grant bleibt
-- rolle, pilot_id, anzeigename); nur Lesen + RPC
-- ----------------------------------------------------------------------------
revoke update (entzogen) on public.mitglieder from public, anon, authenticated;

revoke execute on function public.modul_entzogen(text), public.mitglied_entzogen_setzen(uuid, text[]),
  public.tg_modul_schreibschutz() from public, anon, authenticated;
grant execute on function public.modul_entzogen(text), public.mitglied_entzogen_setzen(uuid, text[])
  to authenticated;
