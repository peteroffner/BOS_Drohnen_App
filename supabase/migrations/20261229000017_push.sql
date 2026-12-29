-- =============================================================================
-- Web Push + automatische Foto-Löschung (Design: docs/BACKEND.md, „Push & Foto-Löschung“)
--
--  push_abos    Push-Abos der Geräte. Schreiben nur über die RPCs, jeder sieht nur eigene.
--  push_config  VAPID-Schlüssel, Cron-Token, Function-URL. Nur service_role; kein Mensch muss
--               die Werte sehen (Token entsteht hier, VAPID-Paar erzeugt die Edge Function).
-- =============================================================================

create table public.push_abos (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid()
             references public.mitglieder (user_id) on delete cascade,
  org_id     uuid not null references public.organisationen (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  erstellt   timestamptz not null default now(),
  zuletzt_ok timestamptz
);
create index push_abos_user_idx on public.push_abos (user_id);
create index push_abos_org_idx  on public.push_abos (org_id);

alter table public.push_abos enable row level security;
revoke all on public.push_abos from public, anon, authenticated;
grant select, delete on public.push_abos to authenticated;
grant all on public.push_abos to service_role;
create policy push_abos_lesen on public.push_abos for select to authenticated
  using (user_id = auth.uid());
create policy push_abos_loeschen on public.push_abos for delete to authenticated
  using (user_id = auth.uid());

create table public.push_config (
  id            boolean primary key default true check (id),
  vapid_public  text,
  vapid_private text,
  -- 244 Bit Zufall (zwei UUIDv4), ohne Abhängigkeit von pgcrypto
  cron_token    text not null default
                replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  -- öffentliche Adresse (steht auch in .env.production), kein Geheimnis
  funktion_url  text not null default 'https://resvlngjjodaysiuvbxw.supabase.co/functions/v1/lage-aufraeumen'
                check (funktion_url ~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/[a-z0-9-]+$')
);
insert into public.push_config default values;

alter table public.push_config enable row level security;  -- bewusst ohne Policies
revoke all on public.push_config from public, anon, authenticated;
grant select, update on public.push_config to service_role;

-- ----------------------------------------------------------------------------
-- RPCs für die App
-- ----------------------------------------------------------------------------
-- Nur bekannte Push-Dienste (sonst könnte der Server zu beliebigen Zielen senden: SSRF).
-- Keine Zugangsdaten, fremden Ports, Leerzeichen oder Backslashes.
create function public.push_abo_speichern(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_org uuid := public.meine_org();
begin
  if v_uid is null or v_org is null then
    raise exception 'Nicht angemeldet' using errcode = '42501';
  end if;
  if p_endpoint is null or length(p_endpoint) > 1000 or p_endpoint !~
     '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com|web\.push\.apple\.com)(:443)?/[A-Za-z0-9._~:/?#@!$&''()*+,;=%-]+$' then
    raise exception 'Unbekannter Push-Dienst' using errcode = '22023';
  end if;
  if p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{80,100}={0,2}$'
     or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{16,40}={0,2}$' then
    raise exception 'Ungültige Schlüssel' using errcode = '22023';
  end if;

  -- Ein fremdes Abo (geteiltes Gerät) wird nur übernommen, wenn der Aufrufer auch dessen
  -- Schlüssel kennt, also denselben Browser benutzt.
  insert into public.push_abos as a (user_id, org_id, endpoint, p256dh, auth)
  values (v_uid, v_org, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
     set user_id = excluded.user_id, org_id = excluded.org_id,
         p256dh = excluded.p256dh, auth = excluded.auth
   where a.user_id = excluded.user_id or (a.p256dh = excluded.p256dh and a.auth = excluded.auth);
  if not found then
    raise exception 'Abo gehört zu einem anderen Benutzer' using errcode = '42501';
  end if;

  -- höchstens 10 Geräte je Benutzer
  delete from public.push_abos where id in (
    select id from public.push_abos where user_id = v_uid
     order by (endpoint = p_endpoint) desc, erstellt desc offset 10);
end $$;

create function public.push_abo_loeschen(p_endpoint text) returns void
language sql security definer set search_path = ''
as $$ delete from public.push_abos where endpoint = p_endpoint and user_id = auth.uid() $$;

-- ausschließlich der öffentliche VAPID-Schlüssel; null = noch nicht eingerichtet
create function public.push_public_key() returns text
language sql stable security definer set search_path = ''
as $$ select vapid_public from public.push_config where id $$;

-- ----------------------------------------------------------------------------
-- Zeitplan (pg_cron + pg_net). Nur dynamisches SQL: ohne die Extensions passiert nichts.
-- ----------------------------------------------------------------------------
create function public.push_cron_aufruf() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_url   text;
  v_token text;
begin
  if to_regnamespace('net') is null then
    return 'pg_net fehlt';
  end if;
  select funktion_url, cron_token into v_url, v_token from public.push_config where id;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 60000)'
    using v_url,
          jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', v_token),
          '{}'::jsonb;
  return 'aufgerufen';
end $$;

create function public.push_zeitplan_einrichten() returns text
language plpgsql set search_path = ''
as $$
begin
  begin
    execute 'create extension if not exists pg_cron with schema pg_catalog';
    execute 'create extension if not exists pg_net with schema extensions';
  exception when others then
    raise notice 'pg_cron/pg_net nicht verfügbar: %', sqlerrm;
  end;
  if to_regnamespace('cron') is null or to_regnamespace('net') is null then
    return 'Nicht eingerichtet: pg_cron und pg_net aktivieren, dann erneut aufrufen';
  end if;
  -- gleicher Jobname = ersetzen, nicht verdoppeln
  execute 'select cron.schedule($1, $2, $3)'
    using 'bos-lage-aufraeumen', '15 6,18 * * *', 'select public.push_cron_aufruf()';
  return 'Zeitplan aktiv (täglich 06:15 und 18:15 UTC)';
end $$;

revoke execute on function
  public.push_abo_speichern(text, text, text), public.push_abo_loeschen(text),
  public.push_public_key(), public.push_cron_aufruf(), public.push_zeitplan_einrichten()
  from public, anon, authenticated;
grant execute on function
  public.push_abo_speichern(text, text, text), public.push_abo_loeschen(text),
  public.push_public_key()
  to authenticated;

select public.push_zeitplan_einrichten();
