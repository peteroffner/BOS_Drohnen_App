/**
 * Reine Logik der Einsatzleitung (ohne React/Dexie/Supabase). Die Grenzwerte entsprechen den
 * Prüfungen in supabase/migrations/20261229000016_einsatzleitung.sql (verbindlich ist der Server).
 */
import type {
  Auftrag,
  AuftragArt,
  AuftragPrioritaet,
  AuftragStatus,
  Einsatz,
  Einsatzleiter,
  Flug,
  GeoPunkt,
  Lage,
  LageDetails,
  LageGeometrie,
  LageObjektArt,
  LageTeamStatus,
  Pilot,
  TeamStatus,
} from '../../db/types'
import { pilotName } from '../../lib/format'
import { mitgliedName } from '../auth/logik'
import { darf, modulErlaubt, type Rolle } from '../../lib/rechte'

export const MAX_NAME = 200
export const MAX_TEAMNAME = 100
export const MAX_NOTIZ = 4000
export const MAX_TEXT = 2000
export const MAX_POLYGON_PUNKTE = 200
export const MAX_DETAIL_KURZ = 200
export const MAX_DETAIL_LANG = 2000
/** formatierbare Bemerkung in den Einsatzdetails (Migration …000019) */
export const MAX_BEMERKUNG = 10_000
export const EINSATZARTEN = ['Personensuche', 'Brand', 'Hochwasser/Unwetter', 'Gefahrstoff', 'Verkehrsunfall', 'Lageerkundung', 'Übung', 'Sonstiges'] as const
export const FOTO_TAGE = 7
export const FOTO_MAX_KANTE = 2048
export const FOTO_MAX_BYTES = 10 * 1024 * 1024

export const TEAM_STATUS_LABEL: Record<TeamStatus, string> = {
  bereit: 'Bereit',
  fliegt: 'Fliegt',
  landet: 'Landet',
  akku: 'Akku tauschen',
  pause: 'Pause',
  abgemeldet: 'Abgemeldet',
}
export const OBJEKT_ART_LABEL: Record<LageObjektArt, string> = {
  poi: 'Interessenspunkt',
  gefahr: 'Gefahr',
  sperrzone: 'Sperrzone',
  suchgebiet: 'Suchgebiet',
  startpunkt: 'Startpunkt',
  befund: 'Befund',
}
export const AUFTRAG_ART_LABEL: Record<AuftragArt, string> = {
  suche: 'Suche',
  erkundung: 'Lageerkundung',
  waermebild: 'Wärmebild',
  dokumentation: 'Dokumentation',
  sonstiges: 'Sonstiges',
}
export const PRIORITAET_LABEL: Record<AuftragPrioritaet, string> = { normal: 'Normal', hoch: 'Hoch', dringend: 'Dringend' }
export const AUFTRAG_STATUS_LABEL: Record<AuftragStatus, string> = {
  offen: 'Offen',
  in_arbeit: 'In Arbeit',
  erledigt: 'Erledigt',
  abgebrochen: 'Abgebrochen',
}

// ------------------------------------------------------------------ Validierung

/** Eingabefehler mit anzeigbarer Meldung */
export class LageFehler extends Error {}

/** Text trimmen und Länge prüfen; leer → undefined (bzw. Fehler, wenn Pflicht) */
export function text(wert: string | undefined, feld: string, max: number, pflicht: true): string
export function text(wert: string | undefined, feld: string, max: number, pflicht?: boolean): string | undefined
export function text(wert: string | undefined, feld: string, max: number, pflicht = false): string | undefined {
  const t = wert?.trim()
  if (!t) {
    if (pflicht) throw new LageFehler(`${feld} fehlt.`)
    return undefined
  }
  if (t.length > max) throw new LageFehler(`${feld} ist zu lang (höchstens ${max} Zeichen).`)
  return t
}

export function punktGueltig(p: GeoPunkt | undefined | null): boolean {
  return !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180
}

export function punktPruefen(p: GeoPunkt): GeoPunkt {
  if (!punktGueltig(p)) throw new LageFehler('Ungültige Koordinaten.')
  return { lat: p.lat, lng: p.lng }
}

export function geometriePruefen(g: LageGeometrie): LageGeometrie {
  if (g.typ === 'punkt') return { typ: 'punkt', ...punktPruefen(g) }
  if (g.typ !== 'polygon' || !Array.isArray(g.punkte)) throw new LageFehler('Unbekannte Geometrie.')
  if (g.punkte.length < 3) throw new LageFehler('Ein Gebiet braucht mindestens 3 Punkte.')
  if (g.punkte.length > MAX_POLYGON_PUNKTE) throw new LageFehler(`Ein Gebiet darf höchstens ${MAX_POLYGON_PUNKTE} Punkte haben.`)
  return { typ: 'polygon', punkte: g.punkte.map(punktPruefen) }
}

export function farbePruefen(farbe: string | undefined): string | undefined {
  if (!farbe) return undefined
  if (!/^#[0-9a-fA-F]{6}$/.test(farbe)) throw new LageFehler('Ungültige Farbe.')
  return farbe
}

/** Leere Felder weg, Längen prüfen; alles leer → undefined */
export function detailsPruefen(d: LageDetails | undefined): LageDetails | undefined {
  if (!d) return undefined
  if (d.einsatzart && !(EINSATZARTEN as readonly string[]).includes(d.einsatzart)) throw new LageFehler('Unbekannte Einsatzart.')
  if (d.alarmZeit && Number.isNaN(Date.parse(d.alarmZeit))) throw new LageFehler('Ungültige Alarmierungszeit.')
  const neu: LageDetails = {
    einsatzart: d.einsatzart || undefined,
    alarmZeit: d.alarmZeit || undefined,
    alarmQuelle: text(d.alarmQuelle, 'Quelle der Alarmierung', MAX_DETAIL_KURZ),
    leitungFeuerwehr: text(d.leitungFeuerwehr, 'Einsatzleitung Feuerwehr', MAX_DETAIL_KURZ),
    kontakt: text(d.kontakt, 'Kontakt/Funkkanal', MAX_DETAIL_KURZ),
    beschreibung: text(d.beschreibung, 'Lagebeschreibung', MAX_DETAIL_LANG),
    bemerkungen: text(d.bemerkungen, 'Bemerkungen', MAX_BEMERKUNG),
  }
  return Object.values(neu).some(Boolean) ? neu : undefined
}

// ------------------------------------------------------------------ Polygon bearbeiten

/** Neuen Punkt in die Mitte der Kante `kante` (von Punkt i zu i+1, die letzte schließt das Gebiet) */
export function punktEinfuegen(punkte: readonly GeoPunkt[], kante: number): GeoPunkt[] {
  if (kante < 0 || kante >= punkte.length || punkte.length >= MAX_POLYGON_PUNKTE) return [...punkte]
  return [...punkte.slice(0, kante + 1), kantenMitte(punkte, kante), ...punkte.slice(kante + 1)]
}

export function kantenMitte(punkte: readonly GeoPunkt[], kante: number): GeoPunkt {
  const a = punkte[kante]
  const b = punkte[(kante + 1) % punkte.length]
  return { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 }
}

/** Mindestens 3 Punkte bleiben */
export function punktEntfernen(punkte: readonly GeoPunkt[], i: number): GeoPunkt[] {
  return punkte.length > 3 ? punkte.filter((_, n) => n !== i) : [...punkte]
}

export function punktVerschieben(punkte: readonly GeoPunkt[], i: number, p: GeoPunkt): GeoPunkt[] {
  return punkte.map((alt, n) => (n === i ? { lat: p.lat, lng: p.lng } : alt))
}

// ------------------------------------------------------------------ Rechte

export interface LageRechte {
  /** Lage bearbeiten/beenden, Objekte, Aufträge */
  fuehren: boolean
  /** Teamstatus, Position, Auftragsstatus, Befunde, Fotos, Tagebuch */
  melden: boolean
  /** beendete Lage wieder aktivieren (nur Administrator) */
  reaktivieren: boolean
  /** beendete Lage wird nachbearbeitet (nur Administrator): kein Teamstatus, keine Fotos, kein Beenden */
  nachbearbeiten: boolean
  /** Lage löschen (nur Administrator) */
  loeschen: boolean
}

const KEINE_RECHTE: LageRechte = { fuehren: false, melden: false, reaktivieren: false, nachbearbeiten: false, loeschen: false }

/** Rolle null = lokaler Modus. Der Einsatzleiter der Lage darf führen, egal mit welcher Rolle. */
export function lageRechte(
  lage: Pick<Lage, 'status' | 'einsatzleiter'> | null | undefined,
  b: { userId?: string; rolle: Rolle | null; entzogen?: readonly string[] },
): LageRechte {
  if (!lage) return KEINE_RECHTE
  const aktiv = lage.status === 'aktiv'
  // lokaler Modus: alles erlaubt
  const admin = !b.rolle || b.rolle === 'admin'
  if (admin) return { fuehren: true, melden: true, reaktivieren: !aktiv, nachbearbeiten: !aktiv, loeschen: true }
  if (!aktiv || !b.rolle || !modulErlaubt(b.rolle, 'modul.einsatzleitung', b.entzogen)) return KEINE_RECHTE
  const leiter = !!b.userId && lage.einsatzleiter.userId === b.userId
  const nichtEntzogen = (a: string) => !b.entzogen?.includes(a)
  const fuehren = (leiter || darf(b.rolle, 'lage.fuehren', b.entzogen)) && nichtEntzogen('lage.fuehren')
  const melden = fuehren || ((leiter || darf(b.rolle, 'lage.melden', b.entzogen)) && nichtEntzogen('lage.melden'))
  return { ...KEINE_RECHTE, fuehren, melden }
}

// ------------------------------------------------------------------ Einsatzleiter

export interface Kandidat {
  pilotId: string
  /** „Dienstgrad Vorname Nachname“ */
  name: string
  /** Konto, das mit dem Piloten verknüpft ist */
  userId?: string
}

/** Aktive Piloten, nach Nachname; `zugaenge` = pilotId → userId (null: unbekannt) */
export function leiterKandidaten(piloten: readonly Pilot[], zugaenge: ReadonlyMap<string, string> | null): Kandidat[] {
  return piloten
    .filter((p) => p.aktiv)
    .sort((a, b) => a.nachname.localeCompare(b.nachname, 'de-AT') || a.vorname.localeCompare(b.vorname, 'de-AT'))
    .map((p) => ({ pilotId: p.id, name: pilotName(p), userId: zugaenge?.get(p.id) }))
}

/** Zugang ohne Pilotprofil, z. B. externer Gast (Rolle leser) */
export interface GastZugang {
  userId: string
  name: string
}

export interface MitgliedZugang {
  user_id: string
  pilot_id: string | null
  anzeigename?: string | null
  email?: string | null
}

/** Zugänge, die nicht über die Pilotenliste wählbar sind (kein bzw. kein aktiver Pilot) */
export function zugaengeOhneProfil(mitglieder: readonly MitgliedZugang[], kandidaten: readonly Kandidat[]): GastZugang[] {
  const waehlbar = new Set(kandidaten.map((k) => k.userId))
  return mitglieder
    .filter((m) => !waehlbar.has(m.user_id))
    .map((m) => ({ userId: m.user_id, name: mitgliedName(m).slice(0, MAX_NAME) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de-AT'))
}

export const leiterAusGast = (g: GastZugang): Einsatzleiter => ({ userId: g.userId, name: g.name, extern: true })

/** Auswahl übernehmen; sind die Zugänge unbekannt, bleibt das Konto desselben Piloten erhalten */
export function leiterAusKandidat(k: Kandidat, bisher?: Einsatzleiter): Einsatzleiter {
  return { pilotId: k.pilotId, name: k.name, userId: k.userId ?? (bisher?.pilotId === k.pilotId ? bisher.userId : undefined) }
}

// ------------------------------------------------------------------ Teams

export const teamId = (lageId: string, einsatzId: string) => `${lageId}_${einsatzId}`

export const externeTeamId = (lageId: string, uuid: string) => `${lageId}_ext_${uuid}`
export const istExternId = (lageId: string, key: string) => key.startsWith(`${lageId}_ext_`)

export const MAX_EXTERN = 200

export interface ExternAngaben {
  organisation?: string
  drohne?: string
  pilot?: string
  kontakt?: string
}

export const offenerFlug = (e: Pick<Einsatz, 'fluege'> | undefined): Flug | undefined => e?.fluege?.find((f) => !f.landung)

/**
 * Effektiver Teamstatus:
 * - abgemeldet und der Einsatz gehört nicht (mehr) zur Lage → abgemeldet
 * - offener Flug → fliegt (bzw. landet, wenn nach dem Start so gemeldet)
 * - „fliegt/landet“ gemeldet, der Flug wurde aber danach gelandet → bereit
 * - sonst der gemeldete Status, ohne Meldung: bereit
 */
export function effektiverStatus(
  lageId: string,
  gemeldet: Pick<LageTeamStatus, 'status' | 'statusZeit'> | undefined,
  einsatz: Pick<Einsatz, 'fluege' | 'lageId'> | undefined,
): TeamStatus {
  if (gemeldet?.status === 'abgemeldet' && einsatz?.lageId !== lageId) return 'abgemeldet'
  const flug = offenerFlug(einsatz)
  if (flug) return gemeldet?.status === 'landet' && (gemeldet.statusZeit ?? '') >= flug.start ? 'landet' : 'fliegt'
  if (!gemeldet) return 'bereit'
  if (gemeldet.status === 'fliegt' || gemeldet.status === 'landet') {
    const seit = gemeldet.statusZeit ?? ''
    if (einsatz?.fluege?.some((f) => f.landung && f.landung >= seit)) return 'bereit'
  }
  return gemeldet.status
}

export interface LageTeam {
  /** Schlüssel des Teams (auch in `Auftrag.einsatzId`): Einsatz-ID, bei externen Teams die lage_teams-ID */
  einsatzId: string
  /** gesetzt = externes Team ohne App */
  extern?: ExternAngaben
  /** fehlt, solange der Einsatz noch nicht synchronisiert ist */
  einsatz?: Einsatz
  teamName: string
  status: TeamStatus
  statusZeit?: string
  position?: LageTeamStatus['position']
  flug?: Flug
}

/** Teams = Einsätze mit `lageId` UND Einträge in `lage_teams` (Zuordnung ohne Einsatz-Schreibrecht). */
export function teamsZusammenfuehren(
  lageId: string,
  meldungen: readonly LageTeamStatus[],
  einsaetze: readonly Einsatz[],
  geraeteNamen: ReadonlyMap<string, string> = new Map(),
): LageTeam[] {
  const nachId = new Map(einsaetze.map((e) => [e.id, e]))
  const gemeldet = new Map<string, LageTeamStatus>()
  for (const m of meldungen) {
    const key = m.extern ? m.id : m.einsatzId
    if (m.lageId === lageId && key) gemeldet.set(key, m)
  }
  const ids = new Set([...gemeldet.keys(), ...einsaetze.filter((e) => e.lageId === lageId).map((e) => e.id)])
  return [...ids]
    .map((einsatzId) => {
      const e = nachId.get(einsatzId)
      const m = gemeldet.get(einsatzId)
      return {
        einsatzId,
        extern: m?.extern ? { organisation: m.organisation, drohne: m.drohne, pilot: m.pilot, kontakt: m.kontakt } : undefined,
        einsatz: e,
        teamName: m?.teamName || e?.teamName || geraeteNamen.get(e?.geraetIds?.[0] ?? '') || e?.fluggebiet || 'Team',
        status: effektiverStatus(lageId, m, e),
        statusZeit: m?.statusZeit,
        position: m?.position,
        flug: offenerFlug(e),
      }
    })
    .sort((a, b) => a.teamName.localeCompare(b.teamName, 'de-AT', { numeric: true }))
}

// ------------------------------------------------------------------ Sortierung, Fotos

const PRIO: Record<AuftragPrioritaet, number> = { dringend: 0, hoch: 1, normal: 2 }
const fertig = (a: Auftrag) => (a.status === 'erledigt' || a.status === 'abgebrochen' ? 1 : 0)

/** Offene zuerst, dann nach Priorität, dann neueste */
export function auftraegeSortieren(a: readonly Auftrag[]): Auftrag[] {
  return [...a].sort((x, y) => fertig(x) - fertig(y) || PRIO[x.prioritaet] - PRIO[y.prioritaet] || y.erteiltAm.localeCompare(x.erteiltAm))
}

export function loeschZeitpunkt(erstelltAm: string): string {
  return new Date(Date.parse(erstelltAm) + FOTO_TAGE * 86_400_000).toISOString()
}

/** Zielgröße: längste Kante höchstens `max`, Seitenverhältnis bleibt, nie vergrößern */
export function zielGroesse(breite: number, hoehe: number, max = FOTO_MAX_KANTE): { breite: number; hoehe: number } {
  const f = Math.min(1, max / Math.max(breite, hoehe, 1))
  return { breite: Math.max(1, Math.round(breite * f)), hoehe: Math.max(1, Math.round(hoehe * f)) }
}
