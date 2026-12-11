-- ============================================================================
-- Pilotwechsel während des Flugs: Piloten, die per `fluege[*].pilotWechsel[*].pilotId`
-- einen Flug übernommen haben, gelten ebenfalls als „eigen“ am Einsatz und dürfen ihn
-- bearbeiten (z. B. den Flug landen). Basis: Definition aus 20261124000005_weitere_piloten.sql
-- (Ersteller, Pilot, weitere Piloten, Piloten der Flüge) – gleiche Signatur.
-- ============================================================================
create or replace function public.einsatz_ist_eigen(p_created_by uuid, p_data jsonb) returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(
    p_created_by = auth.uid()
    or (p_data -> 'rollen' -> 'pilot' ->> 'pilotId') = public.mein_pilot()::text
    or jsonb_path_exists(p_data, '$.rollen.weiterePiloten[*] ? (@.pilotId == $p)',
                         jsonb_build_object('p', public.mein_pilot()::text))
    or jsonb_path_exists(p_data, '$.fluege[*] ? (@.pilotId == $p)',
                         jsonb_build_object('p', public.mein_pilot()::text))
    or jsonb_path_exists(p_data, '$.fluege[*].pilotWechsel[*] ? (@.pilotId == $p)',
                         jsonb_build_object('p', public.mein_pilot()::text)),
    false)
$$;
