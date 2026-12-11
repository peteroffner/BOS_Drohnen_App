-- ============================================================================
-- Sicherheit: Einladung nur einlösen, wenn sie eindeutig ist.
-- Bisher wurde bei mehreren offenen Einladungen (aus verschiedenen Organisationen)
-- für dieselbe E-Mail einfach die neueste eingelöst. Ein Angreifer mit eigener
-- Organisation hätte so – über „Zugang anlegen“ – ein Konto anlegen können, das die
-- Einladung einer FREMDEN Organisation (z. B. mit Rolle admin) annimmt.
-- Neu: Liegen offene Einladungen aus mehr als einer Organisation vor, wird keine
-- automatisch eingelöst (die Administratoren müssen die falsche Einladung löschen).
-- ============================================================================
create or replace function public._einladung_einloesen(p_user_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user auth.users%rowtype;
  v_einl public.einladungen%rowtype;
begin
  select * into v_user from auth.users u where u.id = p_user_id;
  if not found or v_user.email is null or v_user.email_confirmed_at is null then
    return null;
  end if;
  -- schon Mitglied? -> nichts tun (ein Benutzer = eine Organisation)
  if exists (select 1 from public.mitglieder m where m.user_id = p_user_id) then
    return (select m.org_id from public.mitglieder m where m.user_id = p_user_id);
  end if;

  -- mehrdeutig: offene Einladungen aus mehreren Organisationen -> nicht einlösen
  if (select count(distinct e.org_id) from public.einladungen e
       where e.email = lower(btrim(v_user.email)) and e.angenommen_am is null) > 1 then
    raise warning 'Einladung für % nicht eingelöst: offene Einladungen aus mehreren Organisationen', v_user.email;
    return null;
  end if;

  select * into v_einl from public.einladungen e
   where e.email = lower(btrim(v_user.email)) and e.angenommen_am is null
   order by e.erstellt_am desc
   limit 1
   for update;
  if not found then
    return null;
  end if;

  insert into public.mitglieder (org_id, user_id, rolle, pilot_id, email, anzeigename)
  values (v_einl.org_id, p_user_id, v_einl.rolle, v_einl.pilot_id, lower(v_user.email),
          coalesce(v_user.raw_user_meta_data ->> 'anzeigename', v_user.raw_user_meta_data ->> 'name'));

  update public.einladungen
     set angenommen_am = now(), angenommen_von = p_user_id
   where id = v_einl.id;
  return v_einl.org_id;
end $$;

revoke all on function public._einladung_einloesen(uuid) from public, anon, authenticated;
