-- ============================================================================
-- Reservierungen (Antrag → Genehmigung → Ausgabe)
-- Lesen: alle Mitglieder. Beantragen: admin + teamleiter (Sachbearbeiter Drohne).
-- Genehmigen/Ablehnen: nur admin. Sachbearbeiter dürfen nur EIGENE Anträge
-- ändern (solange beantragt) oder stornieren (beantragt/genehmigt).
-- ============================================================================

create table public.reservierungen (like public.piloten including defaults including constraints);
alter table public.reservierungen add primary key (id),
  add foreign key (org_id) references public.organisationen (id) on delete cascade;
create index reservierungen_org_updated_idx on public.reservierungen (org_id, updated_at);

create trigger a_dokument before insert or update on public.reservierungen
  for each row execute function public.tg_dokument();

create or replace function public.tg_reservierung_schutz() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_rolle text;
  v_alt text;
  v_neu text;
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
    return new;
  end if;
  -- UPDATE durch Nicht-Admin: nur eigene Anträge
  v_alt := old.data ->> 'status';
  if old.created_by is distinct from auth.uid() then
    raise exception 'Nur eigene Anträge können geändert werden' using errcode = '42501';
  end if;
  if new.deleted and not old.deleted then
    if v_alt = 'beantragt' then return new; end if;
    raise exception 'Nur offene Anträge können gelöscht werden' using errcode = '42501';
  end if;
  if v_alt = 'beantragt' and v_neu in ('beantragt', 'storniert') then
    return new;
  end if;
  if v_alt = 'genehmigt' and v_neu = 'storniert'
     and (new.data - 'status' - 'grund' - 'geaendertAm') = (old.data - 'status' - 'grund' - 'geaendertAm') then
    return new;
  end if;
  if (new.data - 'geaendertAm') = (old.data - 'geaendertAm') then
    return new; -- unverändertes Speichern (Sync-Wiederholung)
  end if;
  raise exception 'Genehmigen/Ablehnen ist dem Administrator vorbehalten' using errcode = '42501';
end $$;

create trigger b_reservierung_schutz before insert or update on public.reservierungen
  for each row execute function public.tg_reservierung_schutz();

alter table public.reservierungen enable row level security;

create policy lesen on public.reservierungen for select to authenticated
  using (org_id = (select public.meine_org()));
create policy anlegen on public.reservierungen for insert to authenticated
  with check (org_id = (select public.meine_org()) and (select public.meine_rolle()) in ('admin', 'teamleiter'));
create policy aendern on public.reservierungen for update to authenticated
  using      (org_id = (select public.meine_org()) and (select public.meine_rolle()) in ('admin', 'teamleiter'))
  with check (org_id = (select public.meine_org()) and (select public.meine_rolle()) in ('admin', 'teamleiter'));

revoke all on public.reservierungen from public, anon, authenticated;
grant select, insert, update on public.reservierungen to authenticated;
grant all on public.reservierungen to service_role;
revoke execute on function public.tg_reservierung_schutz() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'reservierungen') then
    alter publication supabase_realtime add table public.reservierungen;
  end if;
end $$;
