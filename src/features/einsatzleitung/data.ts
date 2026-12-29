/**
 * Datenschicht der Einsatzleitung: Live-Abfragen (Dexie) und Aktionen.
 * Offline-first: Aktionen schreiben lokal, der Sync überträgt. Verbindlich prüft der Server
 * (RLS/Trigger) – die UI blendet über `useLageRechte` aus.
 * Ausnahme Fotos: nur online im Cloud-Modus (`FOTOS_VERFUEGBAR`); lokal gibt es keine.
 */
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { db, jetzt, neueId } from '../../db/db'
import type {
  Auftrag,
  AuftragArt,
  AuftragPrioritaet,
  AuftragStatus,
  Einsatzleiter,
  GeoPunkt,
  Lage,
  LageDetails,
  LageGeometrie,
  LageMedium,
  LageObjekt,
  LageObjektArt,
  LageSymbol,
  LageTagebuch,
  LageTeamStatus,
  TagebuchArt,
  TeamStatus,
} from '../../db/types'
import { darfEinsatzBearbeiten, type Rolle } from '../../lib/rechte'
import { CLOUD, supabase } from '../../lib/supabase'
import { syncJetzt } from '../../sync'
import { useEntzogen, useMitgliedschaft, useRolle } from '../auth/kontext'
import { istEigenerEinsatz, mitgliedName } from '../auth/logik'
import { fotoAufbereiten } from './foto'
import {
  AUFTRAG_ART_LABEL,
  AUFTRAG_STATUS_LABEL,
  LageFehler,
  MAX_EXTERN,
  MAX_NAME,
  MAX_NOTIZ,
  MAX_TEAMNAME,
  MAX_TEXT,
  OBJEKT_ART_LABEL,
  PRIORITAET_LABEL,
  TEAM_STATUS_LABEL,
  auftraegeSortieren,
  detailsPruefen,
  externeTeamId,
  farbePruefen,
  geometriePruefen,
  istExternId,
  lageRechte,
  loeschZeitpunkt,
  punktPruefen,
  teamId,
  teamsZusammenfuehren,
  text,
  type ExternAngaben,
  type LageRechte,
  type LageTeam,
  type MitgliedZugang,
} from './logik'
import { istSymbol } from './symbole'

export const FOTOS_VERFUEGBAR = CLOUD
const BUCKET = 'lage-medien'

/** Wer handelt – aus `useAkteur()` */
export interface Akteur {
  userId?: string
  name: string
  rolle: Rolle | null
  entzogen?: readonly string[]
  pilotId?: string | null
}

export function useAkteur(): Akteur {
  const m = useMitgliedschaft()
  const rolle = useRolle()
  const entzogen = useEntzogen()
  return useMemo(
    () => ({ userId: m?.userId, name: m ? mitgliedName(m) : 'Lokaler Benutzer', rolle, entzogen, pilotId: m?.pilotId }),
    [m, rolle, entzogen],
  )
}

export function useLageRechte(lage: Lage | null | undefined): LageRechte {
  return lageRechte(lage, useAkteur())
}

// ------------------------------------------------------------------ Live-Abfragen (undefined = lädt)

/** Alle Lagen der Organisation: aktive zuerst, dann neueste */
export function useLagen(orgId: string | undefined): Lage[] | undefined {
  return useLiveQuery(async () => {
    if (!orgId) return []
    const alle = await db.lagen.where('orgId').equals(orgId).toArray()
    return alle.sort((a, b) => Number(a.status !== 'aktiv') - Number(b.status !== 'aktiv') || b.beginn.localeCompare(a.beginn))
  }, [orgId])
}

/** null = nicht gefunden */
export function useLage(id: string | undefined): Lage | null | undefined {
  return useLiveQuery(async () => (id ? ((await db.lagen.get(id)) ?? null) : null), [id])
}

export async function lageTeams(lageId: string): Promise<LageTeam[]> {
  const lage = await db.lagen.get(lageId)
  if (!lage) return []
  const [meldungen, einsaetze, geraete] = await Promise.all([
    db.lage_teams.where('lageId').equals(lageId).toArray(),
    db.einsaetze.where('orgId').equals(lage.orgId).toArray(),
    db.geraete.where('orgId').equals(lage.orgId).toArray(),
  ])
  return teamsZusammenfuehren(lageId, meldungen, einsaetze, new Map(geraete.map((g) => [g.id, g.name])))
}

export function useLageTeams(lageId: string | undefined): LageTeam[] | undefined {
  return useLiveQuery(() => (lageId ? lageTeams(lageId) : []), [lageId])
}

export function useLageObjekte(lageId: string | undefined): LageObjekt[] | undefined {
  return useLiveQuery(() => (lageId ? db.lage_objekte.where('lageId').equals(lageId).toArray() : []), [lageId])
}

export function useAuftraege(lageId: string | undefined): Auftrag[] | undefined {
  return useLiveQuery(async () => (lageId ? auftraegeSortieren(await db.auftraege.where('lageId').equals(lageId).toArray()) : []), [lageId])
}

/** Neueste zuerst */
export function useTagebuch(lageId: string | undefined): LageTagebuch[] | undefined {
  return useLiveQuery(async () => {
    if (!lageId) return []
    const alle = await db.lage_tagebuch.where('lageId').equals(lageId).toArray()
    return alle.sort((a, b) => b.zeit.localeCompare(a.zeit))
  }, [lageId])
}

/** Fotos ohne abgelaufene */
export function useLageMedien(lageId: string | undefined): LageMedium[] | undefined {
  return useLiveQuery(async () => {
    if (!lageId) return []
    const nun = jetzt()
    const alle = await db.lage_medien.where('lageId').equals(lageId).toArray()
    return alle.filter((m) => m.loeschenAb > nun).sort((a, b) => b.erstelltAm.localeCompare(a.erstelltAm))
  }, [lageId])
}

/**
 * Zugänge der Organisation (mit `pilot_id`, falls verknüpft). `null`: unbekannt (lokaler Modus,
 * offline) – dann darf nicht „ohne App-Zugang“ angezeigt werden.
 */
export async function orgZugaenge(): Promise<MitgliedZugang[] | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from('mitglieder').select('user_id, pilot_id, anzeigename, email')
  return error ? null : (data as MitgliedZugang[])
}

/** Pilot → Konto */
export const pilotKonten = (zugaenge: readonly MitgliedZugang[]) => new Map(zugaenge.filter((m) => m.pilot_id).map((m) => [m.pilot_id!, m.user_id]))

// ------------------------------------------------------------------ Hilfen

async function lageLaden(lageId: string): Promise<Lage> {
  const l = await db.lagen.get(lageId)
  if (!l) throw new LageFehler('Lage nicht gefunden.')
  return l
}

async function aktiveLage(lageId: string): Promise<Lage> {
  const l = await lageLaden(lageId)
  if (l.status !== 'aktiv') throw new LageFehler('Die Lage ist beendet.')
  return l
}

/** Aktive Lage – oder beendete zur Nachbearbeitung (Administrator bzw. lokaler Modus) */
async function schreibbareLage(lageId: string, wer: Akteur): Promise<Lage> {
  const l = await lageLaden(lageId)
  if (l.status !== 'aktiv' && wer.rolle !== null && wer.rolle !== 'admin') throw new LageFehler('Die Lage ist beendet.')
  return l
}

async function protokollieren(lage: Lage, wer: Akteur, art: TagebuchArt, inhalt: string): Promise<LageTagebuch> {
  // Beendete Lage: jede Änderung wird als Nachbearbeitung vermerkt (der Server erlaubt nur system/eintrag)
  if (lage.status !== 'aktiv' && art !== 'eintrag') {
    inhalt = `Nachbearbeitung durch ${wer.name}: ${inhalt}`
    art = 'system'
  }
  const e: LageTagebuch = {
    id: neueId(),
    orgId: lage.orgId,
    lageId: lage.id,
    zeit: jetzt(),
    autor: wer.name.slice(0, MAX_NAME) || 'Unbekannt',
    userId: wer.userId,
    art,
    text: inhalt.slice(0, MAX_TEXT),
  }
  await db.lage_tagebuch.add(e)
  return e
}

function einsatzleiterPruefen(l: Einsatzleiter): Einsatzleiter {
  return {
    userId: l.userId || undefined,
    pilotId: l.pilotId || undefined,
    name: text(l.name, 'Name des Einsatzleiters', MAX_NAME, true),
    extern: l.extern || undefined,
  }
}

/**
 * Zugang zum gewählten Piloten nachtragen, falls er beim Auswählen noch nicht bekannt war
 * (Abfrage lief noch bzw. war offline) – sonst bekäme die Person keine Rechte.
 */
async function zugangErgaenzen(l: Einsatzleiter, wer: Akteur): Promise<Einsatzleiter> {
  if (!l.pilotId || l.userId) return l
  const userId = l.pilotId === wer.pilotId ? wer.userId : pilotKonten((await orgZugaenge()) ?? []).get(l.pilotId)
  return userId ? { ...l, userId } : l
}

const leiterText = (l: Einsatzleiter) => `${l.name}${l.extern ? ' (extern)' : ''}`

async function teamName(lageId: string, einsatzId: string | undefined): Promise<string> {
  if (!einsatzId) return 'ohne Team'
  return (await lageTeams(lageId)).find((t) => t.einsatzId === einsatzId)?.teamName ?? 'Team'
}

// ------------------------------------------------------------------ Lage

export interface LageEingabe {
  name: string
  ort?: string
  einsatzleiter: Einsatzleiter
  mittelpunkt?: GeoPunkt
  notiz?: string
  beginn?: string
}

export async function lageAnlegen(orgId: string, eingabe: LageEingabe, wer: Akteur): Promise<Lage> {
  const leiter = await zugangErgaenzen(einsatzleiterPruefen(eingabe.einsatzleiter), wer)
  const lage: Lage = {
    id: neueId(),
    orgId,
    name: text(eingabe.name, 'Name', MAX_NAME, true),
    ort: text(eingabe.ort, 'Ort', MAX_NAME),
    status: 'aktiv',
    beginn: eingabe.beginn ?? jetzt(),
    einsatzleiter: leiter,
    mittelpunkt: eingabe.mittelpunkt && punktPruefen(eingabe.mittelpunkt),
    notiz: text(eingabe.notiz, 'Notiz', MAX_NOTIZ),
  }
  await db.transaction('rw', db.lagen, db.lage_tagebuch, async () => {
    await db.lagen.add(lage)
    await protokollieren(lage, wer, 'system', `Lage „${lage.name}“ angelegt. Einsatzleitung: ${leiterText(lage.einsatzleiter)}`)
  })
  return lage
}

export interface LageAenderung extends Partial<Pick<LageEingabe, 'name' | 'ort' | 'mittelpunkt' | 'notiz'>> {
  details?: LageDetails
  beginn?: string
  ende?: string
}

/** Vergleichstext unabhängig von der Schlüsselreihenfolge (jsonb sortiert um) */
const sortiert = (o: object | undefined) => (o ? JSON.stringify(o, Object.keys(o).sort()) : undefined)

export async function lageBearbeiten(lageId: string, aenderung: LageAenderung, wer: Akteur): Promise<void> {
  await db.transaction('rw', db.lagen, db.lage_tagebuch, async () => {
    const l = await schreibbareLage(lageId, wer)
    const neu: Lage = { ...l }
    if ('name' in aenderung) neu.name = text(aenderung.name, 'Name', MAX_NAME, true)
    if ('ort' in aenderung) neu.ort = text(aenderung.ort, 'Ort', MAX_NAME)
    if ('notiz' in aenderung) neu.notiz = text(aenderung.notiz, 'Notiz', MAX_NOTIZ)
    if ('mittelpunkt' in aenderung) neu.mittelpunkt = aenderung.mittelpunkt && punktPruefen(aenderung.mittelpunkt)
    if ('details' in aenderung) neu.details = detailsPruefen(aenderung.details)
    if (aenderung.beginn) neu.beginn = aenderung.beginn
    if (aenderung.ende && l.status !== 'aktiv') neu.ende = aenderung.ende
    // nur bei geänderten Zeiten prüfen (abweichende Geräteuhren sollen andere Änderungen nicht blockieren)
    if (neu.beginn !== l.beginn || neu.ende !== l.ende) {
      if (neu.ende && neu.ende < neu.beginn) throw new LageFehler('Das Ende liegt vor dem Beginn.')
      if (neu.ende && Date.parse(neu.ende) > Date.now()) throw new LageFehler('Das Ende liegt in der Zukunft.')
    }
    const felder = (
      [
        ['Name', l.name, neu.name],
        ['Ort', l.ort, neu.ort],
        ['Notiz', l.notiz, neu.notiz],
        ['Mittelpunkt', JSON.stringify(l.mittelpunkt), JSON.stringify(neu.mittelpunkt)],
        ['Einsatzdetails', sortiert(l.details), sortiert(neu.details)],
        ['Beginn', l.beginn, neu.beginn],
        ['Ende', l.ende, neu.ende],
      ] as const
    )
      .filter(([, alt, jetztWert]) => alt !== jetztWert)
      .map(([feld]) => feld)
    if (felder.length === 0) return
    await db.lagen.put(neu)
    await protokollieren(neu, wer, 'system', `Lage bearbeitet: ${felder.join(', ')}`)
  })
}

/**
 * Nur Administrator (Server: deleted=true). Einsätze bleiben unverändert. Foto-Dateien werden
 * sofort gelöscht, soweit möglich – den Rest räumt `lage-aufraeumen` ab.
 */
export async function lageLoeschen(lageId: string, wer: Akteur): Promise<void> {
  if (wer.rolle !== null && wer.rolle !== 'admin') throw new LageFehler('Lagen kann nur ein Administrator löschen.')
  const medien = await db.lage_medien.where('lageId').equals(lageId).toArray()
  if (supabase && medien.length) {
    try {
      await supabase.storage.from(BUCKET).remove(medien.map((m) => m.pfad))
    } catch {
      // offline o. Ä.: die Funktion lage-aufraeumen löscht die Dateien gelöschter Fotos
    }
  }
  await db.transaction('rw', db.lagen, db.lage_medien, db.lage_tagebuch, async () => {
    const l = await lageLaden(lageId)
    await protokollieren(l, wer, 'system', `Lage „${l.name}“ gelöscht`)
    await db.lage_medien.bulkDelete(medien.map((m) => m.id))
    await db.lagen.delete(lageId)
  })
}

const LAGE_SYNC_TABELLEN = new Set(['lagen', 'lage_teams', 'lage_objekte', 'auftraege', 'lage_tagebuch', 'lage_medien'])

/** Alle offenen Lage-Änderungen senden; wirft, wenn danach noch etwas aussteht. */
async function lageAenderungenSenden(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new LageFehler('Für die Übergabe ist eine Internetverbindung nötig.')
  await syncJetzt() // meldet Fehler nicht selbst -> Outbox prüfen
  const offen = await db.outbox
    .where('status')
    .equals('offen')
    .filter((e) => LAGE_SYNC_TABELLEN.has(e.tabelle))
    .count()
  if (offen) throw new LageFehler('Noch nicht alle Änderungen übertragen – bitte die Übergabe erneut versuchen.')
}

/**
 * Wer nicht Administrator/Sachbearbeiter ist, verliert mit der Übergabe seine Rechte. Weil der Sync
 * `lagen` vor den übrigen Tabellen sendet, muss vorher alles (inkl. Tagebuch) übertragen sein –
 * sonst lehnt der Server diese Änderungen ab. Dafür ist eine Verbindung nötig.
 */
export async function einsatzleiterSetzen(lageId: string, leiter: Einsatzleiter, wer: Akteur): Promise<void> {
  const einsatzleiter = await zugangErgaenzen(einsatzleiterPruefen(leiter), wer)
  const verliertRechte = wer.rolle !== null && wer.rolle !== 'admin' && wer.rolle !== 'teamleiter' && einsatzleiter.userId !== wer.userId
  await schreibbareLage(lageId, wer)
  if (verliertRechte) await lageAenderungenSenden()
  await db.transaction('rw', db.lagen, db.lage_tagebuch, async () => {
    await protokollieren(await schreibbareLage(lageId, wer), wer, 'system', `Einsatzleitung übergeben an ${leiterText(einsatzleiter)}`)
  })
  if (verliertRechte) await lageAenderungenSenden()
  await db.lagen.put({ ...(await schreibbareLage(lageId, wer)), einsatzleiter })
  if (verliertRechte) await syncJetzt()
}

export async function lageBeenden(lageId: string, wer: Akteur): Promise<void> {
  await db.transaction('rw', db.lagen, db.lage_tagebuch, async () => {
    const l = await aktiveLage(lageId)
    await protokollieren(l, wer, 'system', 'Lage beendet')
    await db.lagen.put({ ...l, status: 'beendet', ende: jetzt() })
  })
}

/** Nur Administrator */
export async function lageReaktivieren(lageId: string, wer: Akteur): Promise<void> {
  await db.transaction('rw', db.lagen, db.lage_tagebuch, async () => {
    const l: Lage = { ...(await lageLaden(lageId)), status: 'aktiv', ende: undefined }
    await db.lagen.put(l)
    await protokollieren(l, wer, 'system', 'Lage wieder aktiviert')
  })
}

// ------------------------------------------------------------------ Teams

/** Teamdatensatz lesen-ändern-schreiben (innerhalb einer Transaktion) */
async function teamSchreiben(lage: Lage, einsatzId: string, wer: Akteur, aenderung: Partial<LageTeamStatus>): Promise<void> {
  const extern = istExternId(lage.id, einsatzId)
  const id = extern ? einsatzId : teamId(lage.id, einsatzId)
  const alt = await db.lage_teams.get(id)
  if (extern) {
    if (!alt) throw new LageFehler('Das externe Team wurde nicht gefunden.')
    if (!lageRechte(lage, wer).fuehren) throw new LageFehler('Externe Teams verwaltet nur die Einsatzleitung.')
  }
  await db.lage_teams.put({
    ...(alt ?? { id, orgId: lage.orgId, lageId: lage.id, einsatzId, status: 'bereit' as const, statusZeit: jetzt() }),
    ...aenderung,
    aktualisiertVon: wer.userId,
  })
}

/** Darf `wer` das Feld `lageId` im Einsatz setzen? (abgeschlossene Einsätze nie) */
function einsatzAenderbar(e: Parameters<typeof istEigenerEinsatz>[0] & { status: string }, wer: Akteur): boolean {
  if (e.status === 'abgeschlossen') return false
  const eigen = istEigenerEinsatz(e, wer.userId ? { userId: wer.userId, pilotId: wer.pilotId } : null)
  return darfEinsatzBearbeiten(wer.rolle, eigen, wer.entzogen)
}

const TEAM_TABELLEN = () => [db.lagen, db.lage_teams, db.lage_tagebuch, db.einsaetze, db.geraete]

/**
 * Einsatz als Drohnenteam zuordnen. `Einsatz.lageId` wird nur gesetzt, wenn der Benutzer den
 * Einsatz bearbeiten darf; sonst reicht der Eintrag in `lage_teams`.
 */
export async function einsatzZuordnen(lageId: string, einsatzId: string, wer: Akteur, optionen: { teamName?: string } = {}): Promise<void> {
  const name = text(optionen.teamName, 'Teamname', MAX_TEAMNAME)
  await db.transaction('rw', TEAM_TABELLEN(), async () => {
    const lage = await aktiveLage(lageId)
    const e = await db.einsaetze.get(einsatzId)
    if (!e || e.orgId !== lage.orgId) throw new LageFehler('Einsatz nicht gefunden.')
    // bisherige Zuordnung in einer anderen aktiven Lage beenden
    for (const t of await db.lage_teams.where('einsatzId').equals(einsatzId).toArray()) {
      if (t.lageId !== lageId && t.status !== 'abgemeldet' && (await db.lagen.get(t.lageId))?.status === 'aktiv')
        await db.lage_teams.put({ ...t, status: 'abgemeldet', statusZeit: jetzt(), aktualisiertVon: wer.userId })
    }
    if (einsatzAenderbar(e, wer)) await db.einsaetze.update(einsatzId, { lageId, teamName: name ?? e.teamName, geaendertAm: jetzt() })
    await teamSchreiben(lage, einsatzId, wer, { status: 'bereit', statusZeit: jetzt(), ...(name ? { teamName: name } : {}) })
    await protokollieren(lage, wer, 'system', `Team ${await teamName(lageId, einsatzId)} angemeldet`)
  })
}

export async function einsatzTrennen(lageId: string, einsatzId: string, wer: Akteur): Promise<void> {
  await db.transaction('rw', TEAM_TABELLEN(), async () => {
    const lage = await schreibbareLage(lageId, wer)
    const name = await teamName(lageId, einsatzId)
    const e = await db.einsaetze.get(einsatzId)
    if (e && e.lageId === lageId && einsatzAenderbar(e, wer)) await db.einsaetze.update(einsatzId, { lageId: undefined, geaendertAm: jetzt() })
    await teamSchreiben(lage, einsatzId, wer, { status: 'abgemeldet', statusZeit: jetzt() })
    await protokollieren(lage, wer, 'system', `Team ${name} abgemeldet`)
  })
}

export async function teamStatusSetzen(lageId: string, einsatzId: string, status: TeamStatus, wer: Akteur): Promise<void> {
  await db.transaction('rw', TEAM_TABELLEN(), async () => {
    const lage = await aktiveLage(lageId)
    const alt = await db.lage_teams.get(istExternId(lageId, einsatzId) ? einsatzId : teamId(lageId, einsatzId))
    await teamSchreiben(lage, einsatzId, wer, { status, statusZeit: jetzt() })
    if (alt?.status !== status) await protokollieren(lage, wer, 'status', `${await teamName(lageId, einsatzId)}: ${TEAM_STATUS_LABEL[status]}`)
  })
}

/** Standort des Teams (Handy-GPS). Kein Tagebuch-Eintrag; Aufrufrate in der UI begrenzen. */
export async function positionSenden(
  lageId: string,
  einsatzId: string,
  position: GeoPunkt & { genauigkeitM?: number; zeit?: string },
  wer: Akteur,
): Promise<void> {
  const p = punktPruefen(position)
  await db.transaction('rw', db.lagen, db.lage_teams, async () => {
    const lage = await aktiveLage(lageId)
    await teamSchreiben(lage, einsatzId, wer, {
      position: {
        ...p,
        genauigkeitM: Number.isFinite(position.genauigkeitM) ? Math.round(position.genauigkeitM!) : undefined,
        zeit: position.zeit ?? jetzt(),
        quelle: 'gps',
      },
    })
  })
}

/** Teamposition von Hand setzen (Einsatzleitung oder Mitglied des Teams), mit Tagebuch-Eintrag */
export async function positionSetzen(lageId: string, einsatzId: string, punkt: GeoPunkt, wer: Akteur): Promise<void> {
  const p = punktPruefen(punkt)
  await db.transaction('rw', TEAM_TABELLEN(), async () => {
    const lage = await aktiveLage(lageId)
    const rechte = lageRechte(lage, wer)
    if (!rechte.fuehren) {
      const e = await db.einsaetze.get(einsatzId)
      const eigen = !!e && istEigenerEinsatz(e, wer.userId ? { userId: wer.userId, pilotId: wer.pilotId } : null)
      if (!rechte.melden || !eigen) throw new LageFehler('Die Position dieses Teams dürfen Sie nicht ändern.')
    }
    await teamSchreiben(lage, einsatzId, wer, { position: { ...p, zeit: jetzt(), quelle: 'manuell' } })
    await protokollieren(lage, wer, 'system', `Position von ${await teamName(lageId, einsatzId)} manuell gesetzt durch ${wer.name}`)
  })
}

// ------------------------------------------------------------------ Externe Teams (ohne App)

export interface ExternesTeamEingabe extends ExternAngaben {
  /** gesetzt = ändern (Schlüssel des Teams) */
  id?: string
  teamName: string
}

/** Nur Einsatzleitung. Kein Einsatz, keine Flugbuch-Einträge. */
export async function externesTeamSpeichern(lageId: string, eingabe: ExternesTeamEingabe, wer: Akteur): Promise<string> {
  const felder = {
    teamName: text(eingabe.teamName, 'Teamname', MAX_TEAMNAME, true),
    organisation: text(eingabe.organisation, 'Organisation', MAX_EXTERN),
    drohne: text(eingabe.drohne, 'Drohne', MAX_EXTERN),
    pilot: text(eingabe.pilot, 'Pilot', MAX_EXTERN),
    kontakt: text(eingabe.kontakt, 'Kontakt', MAX_EXTERN),
  }
  return db.transaction('rw', db.lagen, db.lage_teams, db.lage_tagebuch, async () => {
    const lage = await aktiveLage(lageId)
    if (!lageRechte(lage, wer).fuehren) throw new LageFehler('Externe Teams verwaltet nur die Einsatzleitung.')
    const id = eingabe.id ?? externeTeamId(lage.id, neueId())
    const alt = await db.lage_teams.get(id)
    if (eingabe.id && (!alt?.extern || alt.lageId !== lage.id)) throw new LageFehler('Das externe Team wurde nicht gefunden.')
    await db.lage_teams.put({
      ...(alt ?? { id, orgId: lage.orgId, lageId: lage.id, extern: true, status: 'bereit' as const, statusZeit: jetzt() }),
      ...felder,
      aktualisiertVon: wer.userId,
    })
    await protokollieren(lage, wer, 'system', `Externes Team ${felder.teamName} ${alt ? 'geändert' : 'hinzugefügt'}`)
    return id
  })
}

// ------------------------------------------------------------------ Lageobjekte

export interface ObjektEingabe {
  /** gesetzt = ändern */
  id?: string
  lageId: string
  art: LageObjektArt
  name: string
  geometrie: LageGeometrie
  symbol?: LageSymbol
  farbe?: string
  notiz?: string
  mediumIds?: string[]
}

export async function objektSpeichern(eingabe: ObjektEingabe, wer: Akteur): Promise<LageObjekt> {
  const felder = {
    art: eingabe.art,
    name: text(eingabe.name, 'Name', MAX_NAME, true),
    geometrie: geometriePruefen(eingabe.geometrie),
    // unbekannte Schlüssel fallen weg (Server lehnt sie ab), Gebiete haben kein Symbol
    symbol: eingabe.geometrie.typ === 'punkt' && istSymbol(eingabe.symbol) ? eingabe.symbol : undefined,
    farbe: farbePruefen(eingabe.farbe),
    notiz: text(eingabe.notiz, 'Notiz', MAX_NOTIZ),
    mediumIds: eingabe.mediumIds?.slice(0, 50),
  }
  return db.transaction('rw', db.lagen, db.lage_objekte, db.lage_tagebuch, async () => {
    const lage = await schreibbareLage(eingabe.lageId, wer)
    const alt = eingabe.id ? await db.lage_objekte.get(eingabe.id) : undefined
    if (eingabe.id && (!alt || alt.lageId !== lage.id)) throw new LageFehler('Das Objekt wurde inzwischen entfernt.')
    const o: LageObjekt = {
      id: alt?.id ?? neueId(),
      orgId: lage.orgId,
      lageId: lage.id,
      ...felder,
      mediumIds: felder.mediumIds ?? alt?.mediumIds,
      erstelltVon: alt ? alt.erstelltVon : wer.userId,
    }
    await db.lage_objekte.put(o)
    const art = o.art === 'befund' ? 'befund' : 'system'
    await protokollieren(lage, wer, art, `${OBJEKT_ART_LABEL[o.art]} „${o.name}“ ${alt ? 'geändert' : 'eingetragen'}`)
    return o
  })
}

/** Nur Einsatzleitung */
export async function objektLoeschen(id: string, wer: Akteur): Promise<void> {
  await db.transaction('rw', db.lagen, db.lage_objekte, db.lage_tagebuch, async () => {
    const o = await db.lage_objekte.get(id)
    if (!o) return
    const lage = await schreibbareLage(o.lageId, wer)
    await db.lage_objekte.delete(id)
    await protokollieren(lage, wer, 'system', `${OBJEKT_ART_LABEL[o.art]} „${o.name}“ entfernt`)
  })
}

// ------------------------------------------------------------------ Aufträge

export interface AuftragEingabe {
  einsatzId?: string
  art: AuftragArt
  gebietId?: string
  prioritaet: AuftragPrioritaet
  hinweise?: string
}

const AUFTRAG_TABELLEN = () => [...TEAM_TABELLEN(), db.auftraege, db.lage_objekte]

async function auftragText(a: Auftrag): Promise<string> {
  const gebiet = a.gebietId ? (await db.lage_objekte.get(a.gebietId))?.name : undefined
  return `Auftrag ${AUFTRAG_ART_LABEL[a.art]}${gebiet ? ` (${gebiet})` : ''} an ${await teamName(a.lageId, a.einsatzId)}`
}

export async function auftragErteilen(lageId: string, eingabe: AuftragEingabe, wer: Akteur): Promise<Auftrag> {
  const hinweise = text(eingabe.hinweise, 'Hinweise', MAX_TEXT)
  return db.transaction('rw', AUFTRAG_TABELLEN(), async () => {
    const lage = await schreibbareLage(lageId, wer)
    const a: Auftrag = {
      id: neueId(),
      orgId: lage.orgId,
      lageId,
      einsatzId: eingabe.einsatzId,
      art: eingabe.art,
      gebietId: eingabe.gebietId,
      prioritaet: eingabe.prioritaet,
      hinweise,
      status: 'offen',
      erteiltVon: wer.name.slice(0, MAX_NAME) || 'Unbekannt',
      erteiltAm: jetzt(),
      statusVerlauf: [],
    }
    await db.auftraege.add(a)
    await protokollieren(lage, wer, 'auftrag', `${await auftragText(a)} erteilt, Priorität ${PRIORITAET_LABEL[a.prioritaet]}`)
    return a
  })
}

export async function auftragStatus(auftragId: string, status: AuftragStatus, wer: Akteur): Promise<void> {
  await db.transaction('rw', AUFTRAG_TABELLEN(), async () => {
    const a = await db.auftraege.get(auftragId)
    if (!a) throw new LageFehler('Auftrag nicht gefunden.')
    const lage = await schreibbareLage(a.lageId, wer)
    if (a.status === status) return
    const eintrag = { zeit: jetzt(), status, von: wer.name.slice(0, MAX_NAME) || 'Unbekannt', userId: wer.userId }
    await db.auftraege.put({ ...a, status, statusVerlauf: [...a.statusVerlauf, eintrag] })
    await protokollieren(lage, wer, 'auftrag', `${await auftragText(a)}: ${AUFTRAG_STATUS_LABEL[status]}`)
  })
}

/** Auftrag nachbearbeiten (Status über `auftragStatus`, damit der Verlauf stimmt) */
export async function auftragAendern(auftragId: string, eingabe: AuftragEingabe, wer: Akteur): Promise<void> {
  const hinweise = text(eingabe.hinweise, 'Hinweise', MAX_TEXT)
  await db.transaction('rw', AUFTRAG_TABELLEN(), async () => {
    const a = await db.auftraege.get(auftragId)
    if (!a) throw new LageFehler('Auftrag nicht gefunden.')
    const lage = await schreibbareLage(a.lageId, wer)
    const neu: Auftrag = { ...a, einsatzId: eingabe.einsatzId || undefined, art: eingabe.art, gebietId: eingabe.gebietId, prioritaet: eingabe.prioritaet, hinweise }
    await db.auftraege.put(neu)
    await protokollieren(lage, wer, 'auftrag', `${await auftragText(neu)} geändert`)
  })
}

// ------------------------------------------------------------------ Tagebuch

export async function tagebuchEintrag(lageId: string, inhalt: string, wer: Akteur, art: TagebuchArt = 'eintrag'): Promise<LageTagebuch> {
  const t = text(inhalt, 'Eintrag', MAX_TEXT, true)
  return db.transaction('rw', db.lagen, db.lage_tagebuch, async () => protokollieren(await schreibbareLage(lageId, wer), wer, art, t))
}

// ------------------------------------------------------------------ Fotos (nur Cloud, online)

function cloudNoetig() {
  if (!supabase) throw new LageFehler('Fotos sind nur mit Anmeldung (Cloud-Modus) möglich.')
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new LageFehler('Für Fotos ist eine Internetverbindung nötig.')
  return supabase
}

export async function fotoHochladen(lageId: string, datei: Blob, optionen: { objektId?: string } = {}): Promise<LageMedium> {
  const c = cloudNoetig()
  const lage = await aktiveLage(lageId)
  const jpeg = await fotoAufbereiten(datei)
  await syncJetzt() // die Lage muss am Server existieren, sonst lehnt der Storage ab
  const id = neueId()
  const pfad = `${lage.orgId}/${lage.id}/${id}.jpg`
  const { error } = await c.storage.from(BUCKET).upload(pfad, jpeg, { contentType: 'image/jpeg', upsert: false })
  if (error) throw new LageFehler(`Foto konnte nicht hochgeladen werden (${error.message}).`)
  const erstelltAm = jetzt()
  const medium: LageMedium = {
    id,
    orgId: lage.orgId,
    lageId,
    objektId: optionen.objektId,
    pfad,
    erstelltAm,
    loeschenAb: loeschZeitpunkt(erstelltAm),
    mime: 'image/jpeg',
    groesse: jpeg.size,
  }
  await db.lage_medien.add(medium)
  return medium
}

/** Nur Einsatzleitung */
export async function fotoLoeschen(mediumId: string): Promise<void> {
  const c = cloudNoetig()
  const m = await db.lage_medien.get(mediumId)
  if (!m) return
  const { error } = await c.storage.from(BUCKET).remove([m.pfad])
  if (error) throw new LageFehler(`Foto konnte nicht gelöscht werden (${error.message}).`)
  await db.lage_medien.delete(mediumId)
}

/**
 * blob:-URL eines Fotos (Signatur 10 min gültig, Inhalt als Blob geladen – keine CSP-Erweiterung).
 * Der Aufrufer gibt sie mit URL.revokeObjectURL frei (oder nutzt `useFotoUrl`).
 */
export async function fotoUrl(medium: Pick<LageMedium, 'pfad'>): Promise<string> {
  const c = cloudNoetig()
  const { data, error } = await c.storage.from(BUCKET).createSignedUrl(medium.pfad, 600)
  if (error || !data) throw new LageFehler('Foto nicht verfügbar.')
  const r = await fetch(data.signedUrl, { cache: 'no-store', referrerPolicy: 'no-referrer' })
  if (!r.ok) throw new LageFehler('Foto nicht verfügbar.')
  const blob = await r.blob()
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type)) throw new LageFehler('Unerwarteter Dateityp.')
  return URL.createObjectURL(blob)
}

export function useFotoUrl(medium: Pick<LageMedium, 'pfad'> | undefined): { url?: string; fehler?: string } {
  const pfad = medium?.pfad
  const [stand, setStand] = useState<{ pfad: string; url?: string; fehler?: string }>()
  useEffect(() => {
    if (!pfad) return
    let aktiv = true
    let url: string | undefined
    fotoUrl({ pfad }).then(
      (u) => {
        url = u
        if (aktiv) setStand({ pfad, url: u })
        else URL.revokeObjectURL(u)
      },
      (e: unknown) => {
        if (aktiv) setStand({ pfad, fehler: e instanceof Error ? e.message : 'Foto nicht verfügbar.' })
      },
    )
    return () => {
      aktiv = false
      if (url) URL.revokeObjectURL(url)
      setStand(undefined)
    }
  }, [pfad])
  return stand && stand.pfad === pfad ? { url: stand.url, fehler: stand.fehler } : {}
}
