-- ============================================================================
-- Administratoren dürfen auch abgeschlossene Einsätze löschen (Grabstein
-- deleted = true). Flugstunden/Akkuzyklen werden aus den Einsätzen berechnet
-- und entfallen damit. Alle anderen Rollen: abgeschlossene Einsätze bleiben
-- unveränderlich (nur Nachträge).
-- ============================================================================
create or replace function public.tg_einsatz_schutz() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_alt jsonb;
  v_neu jsonb;
  i int;
begin
  if tg_op = 'DELETE' then
    if old.data ->> 'status' = 'abgeschlossen'
       and exists (select 1 from public.organisationen o where o.id = old.org_id) then
      raise exception 'Abgeschlossene Einsätze können nicht gelöscht werden' using errcode = '42501';
    end if;
    return old;
  end if;

  if old.data ->> 'status' = 'abgeschlossen' then
    if new.deleted then
      if not old.deleted and public.meine_rolle() = 'admin' then
        return new; -- endgültiges Löschen durch Administrator
      end if;
      raise exception 'Abgeschlossene Einsätze kann nur ein Administrator löschen' using errcode = '42501';
    end if;
    if (new.data - 'nachtraege' - 'geaendertAm') is distinct from (old.data - 'nachtraege' - 'geaendertAm') then
      raise exception 'Abgeschlossener Einsatz: nur Nachträge sind erlaubt' using errcode = '42501';
    end if;
    v_alt := coalesce(old.data -> 'nachtraege', '[]'::jsonb);
    v_neu := coalesce(new.data -> 'nachtraege', '[]'::jsonb);
    if jsonb_typeof(v_neu) <> 'array' or jsonb_typeof(v_alt) <> 'array'
       or jsonb_array_length(v_neu) < jsonb_array_length(v_alt) then
      raise exception 'Nachträge dürfen nicht entfernt werden' using errcode = '42501';
    end if;
    for i in 0 .. jsonb_array_length(v_alt) - 1 loop
      if v_neu -> i is distinct from v_alt -> i then
        raise exception 'Bestehende Nachträge sind unveränderlich' using errcode = '42501';
      end if;
    end loop;
  end if;
  return new;
end $$;
