-- ============================================================================
-- Administratoren dürfen abgeschlossene Einsätze inhaltlich bearbeiten – nur
-- mit Pflicht-Kommentar im Änderungsprotokoll (data.aenderungen, append-only):
--   * mindestens ein Eintrag des Administrators selbst (userId = auth.uid()),
--     nicht älter als 12 Stunden, mit Kommentar von mindestens 10 Zeichen
--   * bestehende Einträge bleiben unverändert an gleicher Position
--   * unverändert bleiben: status ('abgeschlossen'), abgeschlossenAm,
--     unterschriften, unterschrift; nachtraege weiter nur append
-- Alle anderen Rollen sowie die Server-Rolle (ohne Anmeldung): wie bisher nur
-- Nachträge. Löschen durch Administrator unverändert erlaubt.
-- ============================================================================
create or replace function public.tg_einsatz_schutz() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_alt jsonb;
  v_neu jsonb;
  v_zeit timestamptz;
  v_ok boolean := false;
  i int;
  el jsonb;
begin
  if tg_op = 'DELETE' then
    if old.data ->> 'status' = 'abgeschlossen'
       and exists (select 1 from public.organisationen o where o.id = old.org_id) then
      raise exception 'Abgeschlossene Einsätze können nicht gelöscht werden' using errcode = '42501';
    end if;
    return old;
  end if;

  if old.data ->> 'status' = 'abgeschlossen' then
    -- Wiederherstellen eines gelöschten abgeschlossenen Einsatzes: nur Administrator
    if old.deleted and not new.deleted
       and auth.role() = 'authenticated' and public.meine_rolle() is distinct from 'admin' then
      raise exception 'Gelöschte abgeschlossene Einsätze kann nur ein Administrator wiederherstellen' using errcode = '42501';
    end if;
    if new.deleted then
      if not old.deleted and public.meine_rolle() = 'admin' then
        return new; -- endgültiges Löschen durch Administrator
      end if;
      raise exception 'Abgeschlossene Einsätze kann nur ein Administrator löschen' using errcode = '42501';
    end if;

    if (new.data - 'nachtraege' - 'geaendertAm') is distinct from (old.data - 'nachtraege' - 'geaendertAm') then
      -- inhaltliche Änderung: nur Administrator mit Kommentar im Änderungsprotokoll
      if auth.role() is distinct from 'authenticated' or public.meine_rolle() is distinct from 'admin' then
        raise exception 'Abgeschlossener Einsatz: nur Nachträge sind erlaubt' using errcode = '42501';
      end if;
      if new.data ->> 'status' is distinct from 'abgeschlossen'
         or new.data -> 'abgeschlossenAm' is distinct from old.data -> 'abgeschlossenAm'
         or new.data -> 'unterschriften' is distinct from old.data -> 'unterschriften'
         or new.data -> 'unterschrift' is distinct from old.data -> 'unterschrift' then
        raise exception 'Abgeschlossener Einsatz: Status, Abschlusszeit und Unterschriften sind unveränderlich' using errcode = '42501';
      end if;

      -- Änderungsprotokoll: nur anhängen
      v_alt := coalesce(old.data -> 'aenderungen', '[]'::jsonb);
      v_neu := coalesce(new.data -> 'aenderungen', '[]'::jsonb);
      if jsonb_typeof(v_neu) <> 'array' or jsonb_typeof(v_alt) <> 'array'
         or jsonb_array_length(v_neu) < jsonb_array_length(v_alt) then
        raise exception 'Änderungsprotokoll: Einträge dürfen nicht entfernt werden' using errcode = '42501';
      end if;
      for i in 0 .. jsonb_array_length(v_alt) - 1 loop
        if v_neu -> i is distinct from v_alt -> i then
          raise exception 'Änderungsprotokoll: bestehende Einträge sind unveränderlich' using errcode = '42501';
        end if;
      end loop;

      -- frischer eigener Eintrag mit Kommentar (max. 12 Stunden alt)
      for i in 0 .. jsonb_array_length(v_neu) - 1 loop
        el := v_neu -> i;
        if jsonb_typeof(el) = 'object'
           and el ->> 'userId' = auth.uid()::text
           and jsonb_typeof(el -> 'kommentar') = 'string'
           and char_length(btrim(el ->> 'kommentar')) >= 10 then
          begin
            v_zeit := (el ->> 'zeit')::timestamptz;
          exception when others then
            v_zeit := null;
          end;
          if v_zeit is not null and v_zeit >= now() - interval '12 hours' and v_zeit <= now() + interval '1 hour' then
            v_ok := true;
            exit;
          end if;
        end if;
      end loop;
      if not v_ok then
        raise exception 'Bearbeitung eines abgeschlossenen Einsatzes erfordert einen aktuellen Kommentar im Änderungsprotokoll (mind. 10 Zeichen, max. 12 Stunden alt)' using errcode = '42501';
      end if;
    end if;

    -- Nachträge: nur anhängen (gilt auch bei Administrator-Bearbeitung)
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
