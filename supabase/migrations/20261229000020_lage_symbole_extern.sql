-- ============================================================================
-- Einsatzleitung: Symbole der Punkt-Markierungen, von Hand gesetzte Teamposition,
-- externe Drohnenteams ohne App. tg_lage_schutz auf Basis von …000019; nur ergänzt:
--   * lage_objekte: data.symbol nur aus fester Liste (= features/einsatzleitung/symbole.ts)
--   * lage_teams: externe Teams (extern=true, ohne einsatzId, id <lageId>_ext_<uuid>)
--     legt nur die Einsatzleitung an bzw. ändert sie; Texte höchstens 200 Zeichen
--   * lage_teams: position.quelle 'gps'|'manuell'; die Position eines Teams ändern nur
--     Einsatzleitung und Mitglieder des Teams (Einsatz „eigen“)
--   * auftraege: als Team (einsatzId) auch ein externes Team derselben Lage
-- VOR dem Ausrollen der App einspielen (SQL Editor, nach …000019).
-- ============================================================================

create or replace function public.tg_lage_schutz() returns trigger
language plpgsql set search_path = ''
as $$
declare
  d        jsonb := new.data;
  o        jsonb;
  v_lage   text;
  v_el     jsonb;
  v_det    jsonb;
  v_alt    jsonb;
  v_neu    jsonb;
  v_zeit   timestamptz;
  v_ende   timestamptz;
  v_uid    uuid := auth.uid();
  v_admin  boolean;
  v_fuehren boolean;
  v_extern boolean;
  i        int;
begin
  -- Server-Jobs/Migrationen (service_role ohne Benutzer): keine Prüfung
  if v_uid is null then
    return new;
  end if;
  v_admin := coalesce(public.meine_rolle() = 'admin', false);
  -- Upsert auf eine vorhandene Zeile: geprüft wird im UPDATE-Durchlauf
  if tg_op = 'INSERT' and public.lage_zeile_vorhanden(tg_table_name, new.id::text) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    o := old.data;
    -- unveränderte Wiederholung (Push erneut gesendet) ist unschädlich
    if new.data = old.data and new.deleted = old.deleted then
      return new;
    end if;
  end if;
  if pg_column_size(d) > 65536 then
    raise exception 'Datensatz zu groß' using errcode = '23514';
  end if;

  -- ------------------------------------------------------------ Lage
  if tg_table_name = 'lagen' then
    if tg_op = 'UPDATE' then
      if new.deleted is distinct from old.deleted and public.meine_rolle() is distinct from 'admin' then
        raise exception 'Lagen kann nur ein Administrator löschen' using errcode = '42501';
      end if;
      -- beendet/gelöscht: nur noch der Administrator (nachbearbeiten, reaktivieren, wiederherstellen)
      if (o ->> 'status' = 'beendet' or old.deleted) and not v_admin then
        raise exception 'Die Lage ist beendet – nur ein Administrator kann sie ändern' using errcode = '42501';
      end if;
    elsif d ->> 'status' is distinct from 'aktiv' or new.deleted then
      raise exception 'Neue Lagen müssen aktiv sein' using errcode = '23514';
    end if;
    if coalesce(d ->> 'status', '') not in ('aktiv', 'beendet')
       or not public.lage_text_ok(d -> 'name', 200, true)
       or not public.lage_text_ok(d -> 'ort', 200)
       or not public.lage_text_ok(d -> 'notiz', 4000)
       or public.lage_zeit(d ->> 'beginn') is null
       or (d -> 'mittelpunkt' is not null and not public.lage_punkt_gueltig(d -> 'mittelpunkt'))
       or jsonb_typeof(d -> 'einsatzleiter') is distinct from 'object'
       or not public.lage_text_ok(d -> 'einsatzleiter' -> 'name', 200, true)
       or not public.lage_text_ok(d -> 'einsatzleiter' -> 'pilotId', 100) then
      raise exception 'Ungültige Lage' using errcode = '23514';
    end if;
    -- Einsatzdetails (optional): nur bekannte Felder, Längen begrenzt
    v_det := d -> 'details';
    if v_det is not null and v_det <> 'null'::jsonb then
      if jsonb_typeof(v_det) <> 'object' then
        raise exception 'Ungültige Einsatzdetails' using errcode = '23514';
      end if;
      if (v_det - array['einsatzart', 'alarmZeit', 'alarmQuelle', 'leitungFeuerwehr', 'kontakt', 'beschreibung', 'bemerkungen']) <> '{}'::jsonb
         or (v_det ->> 'einsatzart' is not null and v_det ->> 'einsatzart' not in
             ('Personensuche', 'Brand', 'Hochwasser/Unwetter', 'Gefahrstoff', 'Verkehrsunfall', 'Lageerkundung', 'Übung', 'Sonstiges'))
         or (v_det ->> 'alarmZeit' is not null and public.lage_zeit(v_det ->> 'alarmZeit') is null)
         or not public.lage_text_ok(v_det -> 'einsatzart', 50)
         or not public.lage_text_ok(v_det -> 'alarmZeit', 40)
         or not public.lage_text_ok(v_det -> 'alarmQuelle', 200)
         or not public.lage_text_ok(v_det -> 'leitungFeuerwehr', 200)
         or not public.lage_text_ok(v_det -> 'kontakt', 200)
         or not public.lage_text_ok(v_det -> 'beschreibung', 2000)
         or not public.lage_text_ok(v_det -> 'bemerkungen', 10000) then
        raise exception 'Ungültige Einsatzdetails' using errcode = '23514';
      end if;
    end if;
    -- verknüpfter Pilot muss zur Organisation gehören (nur bei Neuanlage/Wechsel prüfen)
    if d -> 'einsatzleiter' ->> 'pilotId' is not null
       and (tg_op = 'INSERT' or d -> 'einsatzleiter' ->> 'pilotId' is distinct from o -> 'einsatzleiter' ->> 'pilotId')
       and not exists (select 1 from public.piloten p
                        where p.org_id = new.org_id and p.id::text = d -> 'einsatzleiter' ->> 'pilotId') then
      raise exception 'Der Einsatzleiter gehört nicht zur Organisation' using errcode = '42501';
    end if;
    if d ->> 'status' = 'beendet' then
      v_ende := public.lage_zeit(d ->> 'ende');
      if v_ende is null or v_ende > now() + interval '5 minutes' then
        raise exception 'Beendete Lage braucht einen gültigen Endzeitpunkt' using errcode = '23514';
      end if;
    end if;
    -- Einsatzleiter-Konto muss zur Organisation gehören (nur bei Neuanlage/Wechsel prüfen)
    if d -> 'einsatzleiter' ->> 'userId' is not null
       and (tg_op = 'INSERT' or d -> 'einsatzleiter' ->> 'userId' is distinct from o -> 'einsatzleiter' ->> 'userId')
       and not exists (select 1 from public.mitglieder m
                        where m.org_id = new.org_id and m.user_id::text = d -> 'einsatzleiter' ->> 'userId') then
      raise exception 'Der Einsatzleiter gehört nicht zur Organisation' using errcode = '42501';
    end if;
    return new;
  end if;

  -- ------------------------------------------------------------ alle Kind-Tabellen
  v_lage := d ->> 'lageId';
  if v_lage is null then
    raise exception 'lageId fehlt' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and v_lage is distinct from o ->> 'lageId' then
    raise exception 'lageId ist unveränderlich' using errcode = '42501';
  end if;
  if not exists (select 1 from public.lagen l where l.id::text = v_lage and l.org_id = new.org_id) then
    raise exception 'Lage nicht gefunden' using errcode = '42501';
  end if;
  if not public.lage_ist_aktiv(v_lage) then
    -- Ausnahme Tagebuch: offline erfasste Einträge aus der Zeit VOR dem Ende,
    -- nachgereicht innerhalb von 24 Stunden nach dem Ende
    v_ende := (select public.lage_zeit(l.data ->> 'ende') from public.lagen l
                where l.id::text = v_lage and not l.deleted and l.data ->> 'status' = 'beendet');
    if not (tg_table_name = 'lage_tagebuch' and tg_op = 'INSERT' and v_ende is not null
            and now() <= v_ende + interval '24 hours'
            and coalesce(public.lage_zeit(d ->> 'zeit') <= v_ende, false)) then
      -- Nachbearbeitung durch den Administrator (auch gelöschte Lagen: der Client sendet
      -- das Löschen der Lage VOR dem Tagebuch-Eintrag und den Foto-Metadaten)
      if not v_admin then
        raise exception 'Die Lage ist beendet' using errcode = '42501';
      end if;
      -- je Tabelle verschachtelt: OLD gibt es nur beim UPDATE
      if tg_table_name = 'lage_tagebuch' then
        if coalesce(d ->> 'art', '') not in ('system', 'eintrag') then
          raise exception 'Die Lage ist beendet' using errcode = '42501';
        end if;
      elsif tg_table_name = 'lage_teams' then
        if not new.deleted and d ->> 'status' is distinct from 'abgemeldet' then
          raise exception 'Die Lage ist beendet – Teams können nur abgemeldet werden' using errcode = '42501';
        end if;
      elsif tg_table_name = 'lage_medien' then
        if tg_op = 'INSERT' then
          raise exception 'Die Lage ist beendet' using errcode = '42501';
        end if;
      end if;
    end if;
  end if;
  v_fuehren := public.lage_darf_fuehren(v_lage);

  -- ------------------------------------------------------------ Teamstatus
  if tg_table_name = 'lage_teams' then
    if new.deleted and not v_fuehren then
      raise exception 'Teams entfernt nur die Einsatzleitung' using errcode = '42501';
    end if;
    v_extern := coalesce(d -> 'extern' = 'true'::jsonb, false);
    if (d -> 'extern' is not null and not v_extern)
       or (tg_op = 'UPDATE' and v_extern is distinct from coalesce(o -> 'extern' = 'true'::jsonb, false)) then
      raise exception 'Das Kennzeichen „extern“ ist ungültig bzw. unveränderlich' using errcode = '23514';
    end if;
    if v_extern then
      -- externes Team ohne App: nur die Einsatzleitung (lage.fuehren nicht entzogen)
      if not v_fuehren or public.modul_entzogen('lage.fuehren') then
        raise exception 'Externe Teams verwaltet nur die Einsatzleitung' using errcode = '42501';
      end if;
      if d -> 'einsatzId' is not null
         or new.id !~ ('^' || v_lage || '_ext_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
        raise exception 'Externes Team: id muss <lageId>_ext_<uuid> sein (ohne einsatzId)' using errcode = '23514';
      end if;
      if not public.lage_text_ok(d -> 'teamName', 100, true)
         or not public.lage_text_ok(d -> 'organisation', 200)
         or not public.lage_text_ok(d -> 'drohne', 200)
         or not public.lage_text_ok(d -> 'pilot', 200)
         or not public.lage_text_ok(d -> 'kontakt', 200) then
        raise exception 'Ungültiges externes Team' using errcode = '23514';
      end if;
    else
      if new.id is distinct from v_lage || '_' || coalesce(d ->> 'einsatzId', '') then
        raise exception 'id muss <lageId>_<einsatzId> sein' using errcode = '23514';
      end if;
      if not exists (select 1 from public.einsaetze e where e.id::text = d ->> 'einsatzId' and e.org_id = new.org_id) then
        raise exception 'Einsatz nicht gefunden' using errcode = '23514';
      end if;
    end if;
    if coalesce(d ->> 'status', '') not in ('bereit', 'fliegt', 'landet', 'akku', 'pause', 'abgemeldet')
       or not public.lage_text_ok(d -> 'teamName', 100)
       or (d -> 'position' is not null and not public.lage_punkt_gueltig(d -> 'position')) then
      raise exception 'Ungültiger Teamstatus' using errcode = '23514';
    end if;
    if not public.lage_text_ok(d -> 'position' -> 'quelle', 10)
       or coalesce(d -> 'position' ->> 'quelle', 'gps') not in ('gps', 'manuell') then
      raise exception 'Ungültige Positionsquelle' using errcode = '23514';
    end if;
    -- Position (auch erstmals oder entfernt): Einsatzleitung oder Mitglied des Teams
    if not v_fuehren and d -> 'position' is distinct from o -> 'position'
       and not exists (select 1 from public.einsaetze e
                        where e.id::text = d ->> 'einsatzId' and e.org_id = new.org_id
                          and public.einsatz_ist_eigen(e.created_by, e.data)) then
      raise exception 'Die Position ändern nur die Einsatzleitung und das Team selbst' using errcode = '42501';
    end if;
    if d ->> 'aktualisiertVon' is not null and d ->> 'aktualisiertVon' <> v_uid::text then
      raise exception 'aktualisiertVon muss der angemeldete Benutzer sein' using errcode = '42501';
    end if;

  -- ------------------------------------------------------------ Lageobjekte
  elsif tg_table_name = 'lage_objekte' then
    if coalesce(d ->> 'art', '') not in ('poi', 'gefahr', 'sperrzone', 'suchgebiet', 'startpunkt', 'befund')
       or not public.lage_text_ok(d -> 'name', 200, true)
       or not public.lage_text_ok(d -> 'notiz', 4000)
       or (d ->> 'farbe' is not null and d ->> 'farbe' !~ '^#[0-9a-fA-F]{6}$') then
      raise exception 'Ungültiges Lageobjekt' using errcode = '23514';
    end if;
    if d -> 'symbol' is not null
       and (jsonb_typeof(d -> 'symbol') <> 'string'
            or d ->> 'symbol' not in ('poi', 'person', 'fund', 'einsatzleitung', 'sammelplatz', 'bereitstellung', 'fahrzeug',
                                      'hubschrauber', 'wasser', 'brand', 'gefahr', 'sperre', 'funk', 'kamera', 'info', 'startpunkt')) then
      raise exception 'Unbekanntes Symbol' using errcode = '23514';
    end if;
    if d -> 'mediumIds' is not null
       and (jsonb_typeof(d -> 'mediumIds') <> 'array' or jsonb_array_length(d -> 'mediumIds') > 50) then
      raise exception 'Ungültige Fotoliste' using errcode = '23514';
    end if;
    if d -> 'geometrie' ->> 'typ' = 'punkt' then
      if not public.lage_punkt_gueltig(d -> 'geometrie') then
        raise exception 'Ungültige Koordinaten' using errcode = '23514';
      end if;
    elsif d -> 'geometrie' ->> 'typ' = 'polygon' then
      if jsonb_typeof(d -> 'geometrie' -> 'punkte') is distinct from 'array' then
        raise exception 'Polygon ohne Punkte' using errcode = '23514';
      end if;
      if jsonb_array_length(d -> 'geometrie' -> 'punkte') not between 3 and 200
         or exists (select 1 from jsonb_array_elements(d -> 'geometrie' -> 'punkte') p
                     where not public.lage_punkt_gueltig(p.value)) then
        raise exception 'Polygon: 3 bis 200 gültige Punkte' using errcode = '23514';
      end if;
    else
      raise exception 'Unbekannte Geometrie' using errcode = '23514';
    end if;
    if not v_fuehren then
      if d ->> 'art' <> 'befund' or new.deleted
         or (tg_op = 'UPDATE' and (o ->> 'art' <> 'befund' or old.created_by is distinct from v_uid or old.deleted)) then
        raise exception 'Nur die Einsatzleitung darf dieses Objekt ändern' using errcode = '42501';
      end if;
    end if;

  -- ------------------------------------------------------------ Aufträge
  elsif tg_table_name = 'auftraege' then
    v_neu := coalesce(d -> 'statusVerlauf', '[]'::jsonb);
    v_alt := case when tg_op = 'UPDATE' then coalesce(o -> 'statusVerlauf', '[]'::jsonb) else '[]'::jsonb end;
    if coalesce(d ->> 'art', '') not in ('suche', 'erkundung', 'waermebild', 'dokumentation', 'sonstiges')
       or coalesce(d ->> 'prioritaet', '') not in ('normal', 'hoch', 'dringend')
       or coalesce(d ->> 'status', '') not in ('offen', 'in_arbeit', 'erledigt', 'abgebrochen')
       or not public.lage_text_ok(d -> 'hinweise', 2000)
       or not public.lage_text_ok(d -> 'erteiltVon', 200, true)
       or jsonb_typeof(v_neu) <> 'array' then
      raise exception 'Ungültiger Auftrag' using errcode = '23514';
    end if;
    if d ->> 'einsatzId' is not null
       and (tg_op = 'INSERT' or d ->> 'einsatzId' is distinct from o ->> 'einsatzId')
       and not exists (select 1 from public.einsaetze e where e.id::text = d ->> 'einsatzId' and e.org_id = new.org_id)
       and not exists (select 1 from public.lage_teams t
                        where t.id = d ->> 'einsatzId' and t.org_id = new.org_id and not t.deleted
                          and t.data ->> 'lageId' = v_lage and t.data -> 'extern' = 'true'::jsonb) then
      raise exception 'Einsatz nicht gefunden' using errcode = '23514';
    end if;
    if not v_fuehren then
      if tg_op = 'INSERT' then
        raise exception 'Aufträge erteilt nur die Einsatzleitung' using errcode = '42501';
      end if;
      if (d - 'status' - 'statusVerlauf') is distinct from (o - 'status' - 'statusVerlauf') or new.deleted <> old.deleted then
        raise exception 'Nur der Status eines Auftrags darf gemeldet werden' using errcode = '42501';
      end if;
    end if;
    -- Statusverlauf: nur anhängen, neue Einträge nur im eigenen Namen
    if jsonb_array_length(v_neu) < jsonb_array_length(v_alt) or jsonb_array_length(v_neu) > 500 then
      raise exception 'Statusverlauf ungültig' using errcode = '42501';
    end if;
    for i in 0 .. jsonb_array_length(v_neu) - 1 loop
      v_el := v_neu -> i;
      if i < jsonb_array_length(v_alt) then
        if v_el is distinct from v_alt -> i then
          raise exception 'Statusverlauf ist unveränderlich' using errcode = '42501';
        end if;
      elsif v_el ->> 'userId' is distinct from v_uid::text
            or coalesce(v_el ->> 'status', '') not in ('offen', 'in_arbeit', 'erledigt', 'abgebrochen')
            or not public.lage_text_ok(v_el -> 'von', 200, true)
            or public.lage_zeit(v_el ->> 'zeit') is null
            or public.lage_zeit(v_el ->> 'zeit') > now() + interval '5 minutes' then
        raise exception 'Ungültiger Eintrag im Statusverlauf' using errcode = '42501';
      end if;
    end loop;
    if tg_op = 'UPDATE' and d ->> 'status' is distinct from o ->> 'status'
       and (jsonb_array_length(v_neu) = jsonb_array_length(v_alt) or v_neu -> -1 ->> 'status' is distinct from d ->> 'status') then
      raise exception 'Statuswechsel ohne Eintrag im Statusverlauf' using errcode = '42501';
    end if;

  -- ------------------------------------------------------------ Tagebuch (nur INSERT)
  elsif tg_table_name = 'lage_tagebuch' then
    v_zeit := public.lage_zeit(d ->> 'zeit');
    if d ->> 'userId' is distinct from v_uid::text then
      raise exception 'userId muss der angemeldete Benutzer sein' using errcode = '42501';
    end if;
    if new.deleted or v_zeit is null or v_zeit > now() + interval '5 minutes' then
      raise exception 'Tagebuch: Zeitpunkt ungültig' using errcode = '42501';
    end if;
    if coalesce(d ->> 'art', '') not in ('eintrag', 'status', 'auftrag', 'befund', 'system')
       or not public.lage_text_ok(d -> 'text', 2000, true)
       or not public.lage_text_ok(d -> 'autor', 200, true) then
      raise exception 'Ungültiger Tagebuch-Eintrag' using errcode = '23514';
    end if;
    -- Autorenname kommt vom Server (kein Unterschieben fremder Namen)
    new.data := jsonb_set(new.data, '{autor}', to_jsonb(coalesce(
      (select nullif(btrim(m.anzeigename), '') from public.mitglieder m where m.user_id = v_uid),
      d ->> 'autor')));

  -- ------------------------------------------------------------ Foto-Metadaten
  elsif tg_table_name = 'lage_medien' then
    if tg_op = 'INSERT' then
      -- Pfad exakt <org>/<lage>/<id>.<ext>: der Löschjob arbeitet mit Server-Rechten
      if coalesce(d ->> 'pfad', '') !~ ('^' || new.org_id::text || '/' || v_lage || '/' || new.id::text || '\.(jpg|png|webp)$') then
        raise exception 'Ungültiger Speicherpfad' using errcode = '42501';
      end if;
      v_zeit := public.lage_zeit(d ->> 'erstelltAm');
      v_ende := public.lage_zeit(d ->> 'loeschenAb');
      if v_zeit is null or v_ende is null or v_zeit > now() + interval '5 minutes'
         or v_ende > least(v_zeit, now()) + interval '7 days 5 minutes' then
        raise exception 'Fotos müssen spätestens nach 7 Tagen gelöscht werden' using errcode = '42501';
      end if;
      if coalesce(d ->> 'mime', '') not in ('image/jpeg', 'image/png', 'image/webp')
         or jsonb_typeof(d -> 'groesse') is distinct from 'number'
         or (d ->> 'groesse')::numeric not between 1 and 10485760 then
        raise exception 'Ungültige Foto-Daten' using errcode = '23514';
      end if;
    else
      if (d - 'objektId') is distinct from (o - 'objektId') then
        raise exception 'Foto-Daten sind unveränderlich' using errcode = '42501';
      end if;
      if not v_fuehren and (new.deleted <> old.deleted or old.created_by is distinct from v_uid) then
        raise exception 'Nur die Einsatzleitung darf dieses Foto ändern' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end $$;

-- Zusätzlich in den Policies: externe Teams nur durch die Einsatzleitung
alter policy anlegen on public.lage_teams
  with check (org_id = (select public.meine_org()) and public.lage_darf_melden(data ->> 'lageId')
              and (data -> 'extern' is null or public.lage_darf_fuehren(data ->> 'lageId')));
alter policy aendern on public.lage_teams
  using      (org_id = (select public.meine_org()) and public.lage_darf_melden(data ->> 'lageId')
              and (data -> 'extern' is null or public.lage_darf_fuehren(data ->> 'lageId')))
  with check (org_id = (select public.meine_org()) and public.lage_darf_melden(data ->> 'lageId')
              and (data -> 'extern' is null or public.lage_darf_fuehren(data ->> 'lageId')));
