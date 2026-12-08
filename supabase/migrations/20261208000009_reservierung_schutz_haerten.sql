-- ============================================================================
-- Härtung (Security-Review 08.12.2026):
-- * Nicht-Admins können Verwaltungsfelder nicht selbst setzen: statusVorStorno
--   wird vom Server bestimmt (beantragt → storniert = 'beantragt',
--   genehmigt → storniert = 'genehmigt'); entschiedenVon/-Am und ausleiheId
--   bleiben bei offenen Anträgen auf dem alten Stand.
-- * Gelöschte Reservierungen kann nur der Admin wiederherstellen.
-- ============================================================================
create or replace function public.tg_reservierung_schutz() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_rolle text;
  v_alt text;
  v_neu text;
  k text;
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    return new;
  end if;
  v_rolle := public.meine_rolle()::text;
  if v_rolle = 'admin' then
    return new;
  end if;
  v_neu := new.data ->> 'status';
  if tg_op = 'INSERT' then
    if v_neu is distinct from 'beantragt' or new.deleted then
      raise exception 'Neue Reservierungen sind Anträge (Status beantragt)' using errcode = '42501';
    end if;
    -- Verwaltungsfelder darf ein Antragsteller nicht mitschicken
    new.data := new.data - 'statusVorStorno' - 'entschiedenVon' - 'entschiedenAm' - 'ausleiheId';
    return new;
  end if;
  v_alt := old.data ->> 'status';
  if old.created_by is distinct from auth.uid() then
    raise exception 'Nur eigene Anträge können geändert werden' using errcode = '42501';
  end if;
  if old.deleted and not new.deleted then
    raise exception 'Gelöschte Reservierungen kann nur der Administrator wiederherstellen' using errcode = '42501';
  end if;
  if new.deleted and not old.deleted then
    if v_alt = 'beantragt' then return new; end if;
    raise exception 'Nur offene Anträge können gelöscht werden' using errcode = '42501';
  end if;
  if v_alt = 'beantragt' and v_neu in ('beantragt', 'storniert') then
    -- Verwaltungsfelder bleiben wie vom Server/Admin gesetzt
    foreach k in array array['entschiedenVon', 'entschiedenAm', 'ausleiheId'] loop
      if old.data ? k then
        new.data := jsonb_set(new.data, array[k], old.data -> k);
      else
        new.data := new.data - k;
      end if;
    end loop;
    if v_neu = 'storniert' then
      new.data := jsonb_set(new.data, '{statusVorStorno}', '"beantragt"');
    else
      new.data := new.data - 'statusVorStorno';
    end if;
    return new;
  end if;
  if v_alt = 'genehmigt' and v_neu = 'storniert'
     and (new.data - 'status' - 'grund' - 'geaendertAm' - 'statusVorStorno') = (old.data - 'status' - 'grund' - 'geaendertAm' - 'statusVorStorno') then
    new.data := jsonb_set(new.data, '{statusVorStorno}', '"genehmigt"');
    return new;
  end if;
  if (new.data - 'geaendertAm') = (old.data - 'geaendertAm') then
    return new; -- unverändertes Speichern (Sync-Wiederholung)
  end if;
  raise exception 'Genehmigen/Ablehnen ist dem Administrator vorbehalten' using errcode = '42501';
end $$;
