-- ============================================================================
-- Mehrere Piloten je Einsatz: auch weitere Piloten (data.rollen.weiterePiloten)
-- gelten als „eigen“ und dürfen den Einsatz bearbeiten.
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
                         jsonb_build_object('p', public.mein_pilot()::text)),
    false)
$$;
