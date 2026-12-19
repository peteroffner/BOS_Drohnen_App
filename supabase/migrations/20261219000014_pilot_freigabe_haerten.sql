-- ============================================================================
-- Sicherheit: Nicht-Administratoren dürfen beim ANLEGEN eines Piloten keine
-- Freigabe setzen. Bisher wurde nur der exakte JSON-Wert true abgelehnt; ein
-- anderer „wahrer“ Wert (z. B. 1 oder "ja") wäre in der App als Freigabe gewertet
-- worden. Neu: erteilt muss fehlen, null oder false sein.
-- ============================================================================
create or replace function public.tg_pilot_schutz() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_rolle public.rolle := public.meine_rolle();
begin
  if auth.uid() is null or v_rolle = 'admin' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Upsert auf einen bestehenden Datensatz: wird zum UPDATE (dort geprüft)
    if exists (select 1 from public.piloten p where p.id = new.id) then
      return new;
    end if;
    if coalesce(new.data -> 'freigabe' -> 'erteilt', 'null'::jsonb) not in ('false'::jsonb, 'null'::jsonb) then
      raise exception 'Freigabe darf nur ein Administrator erteilen' using errcode = '42501';
    end if;
    return new;
  end if;
  if (new.data -> 'freigabe') is distinct from (old.data -> 'freigabe') then
    raise exception 'Freigabe darf nur ein Administrator ändern' using errcode = '42501';
  end if;
  if (new.data -> 'aktiv') is distinct from (old.data -> 'aktiv') then
    raise exception 'aktiv/inaktiv darf nur ein Administrator ändern' using errcode = '42501';
  end if;
  if v_rolle = 'pilot' then
    if new.id is distinct from public.mein_pilot() then
      raise exception 'Piloten dürfen nur den eigenen Datensatz ändern' using errcode = '42501';
    end if;
    if new.deleted <> old.deleted then
      raise exception 'Piloten dürfen den eigenen Datensatz nicht löschen' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

revoke execute on function public.tg_pilot_schutz() from public, anon, authenticated;
