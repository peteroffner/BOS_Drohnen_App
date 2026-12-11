-- ============================================================================
-- Termine (Kalender: Übung, Schulung, Besprechung, Wartung, Sonstiges)
-- Lesen: alle Mitglieder der Organisation.
-- Anlegen/Ändern/Löschen (deleted = true): admin + teamleiter (Sachbearbeiter Drohne).
-- ============================================================================

create table public.termine (like public.piloten including defaults including constraints);
alter table public.termine add primary key (id),
  add foreign key (org_id) references public.organisationen (id) on delete cascade;
create index termine_org_updated_idx on public.termine (org_id, updated_at);

create trigger a_dokument before insert or update on public.termine
  for each row execute function public.tg_dokument();

alter table public.termine enable row level security;

create policy lesen on public.termine for select to authenticated
  using (org_id = (select public.meine_org()));
create policy anlegen on public.termine for insert to authenticated
  with check (org_id = (select public.meine_org()) and (select public.meine_rolle()) in ('admin', 'teamleiter'));
create policy aendern on public.termine for update to authenticated
  using      (org_id = (select public.meine_org()) and (select public.meine_rolle()) in ('admin', 'teamleiter'))
  with check (org_id = (select public.meine_org()) and (select public.meine_rolle()) in ('admin', 'teamleiter'));

revoke all on public.termine from public, anon, authenticated;
grant select, insert, update on public.termine to authenticated;
grant all on public.termine to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'termine') then
    alter publication supabase_realtime add table public.termine;
  end if;
end $$;
