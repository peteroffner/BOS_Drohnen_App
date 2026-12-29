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
  Flug,
  GeoPunkt,
  Lage,
  LageGeometrie,
  LageObjektArt,
  LageTeamStatus,
  TeamStatus,
} from '../../db/types'
import { darf, modulErlaubt, type Rolle } from '../../lib/rechte'

export const MAX_NAME = 200
export const MAX_TEAMNAME = 100
export const MAX_NOTIZ = 4000
export const MAX_TEXT = 2000
export const MAX_POLYGON_PUNKTE = 200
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

// ------------------------------------------------------------------ Rechte

export interface LageRechte {
  /** Lage bearbeiten/beenden, Objekte, Aufträge */
  fuehren: boolean
  /** Teamstatus, Position, Auftragsstatus, Befunde, Fotos, Tagebuch */
  melden: boolean
  /** beendete Lage wieder aktivieren (nur Administrator) */
  reaktivieren: boolean
}

const KEINE_RECHTE: LageRechte = { fuehren: false, melden: false, reaktivieren: false }

/** Rolle null = lokaler Modus. Der Einsatzleiter der Lage darf führen, egal mit welcher Rolle. */
export function lageRechte(
  lage: Pick<Lage, 'status' | 'einsatzleiter'> | null | undefined,
  b: { userId?: string; rolle: Rolle | null; entzogen?: readonly string[] },
): LageRechte {
  if (!lage) return KEINE_RECHTE
  const aktiv = lage.status === 'aktiv'
  if (!b.rolle) return { fuehren: aktiv, melden: aktiv, reaktivieren: !aktiv }
  const reaktivieren = !aktiv && b.rolle === 'admin'
  if (!aktiv || !modulErlaubt(b.rolle, 'modul.einsatzleitung', b.entzogen)) return { ...KEINE_RECHTE, reaktivieren }
  const leiter = !!b.userId && lage.einsatzleiter.userId === b.userId
  const nichtEntzogen = (a: string) => b.rolle === 'admin' || !b.entzogen?.includes(a)
  const fuehren = (leiter || darf(b.rolle, 'lage.fuehren', b.entzogen)) && nichtEntzogen('lage.fuehren')
  const melden = fuehren || ((leiter || darf(b.rolle, 'lage.melden', b.entzogen)) && nichtEntzogen('lage.melden'))
  return { fuehren, melden, reaktivieren }
}

// ------------------------------------------------------------------ Teams

export const teamId = (lageId: string, einsatzId: string) => `${lageId}_${einsatzId}`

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
  einsatzId: string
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
  const gemeldet = new Map(meldungen.filter((m) => m.lageId === lageId).map((m) => [m.einsatzId, m]))
  const ids = new Set([...gemeldet.keys(), ...einsaetze.filter((e) => e.lageId === lageId).map((e) => e.id)])
  return [...ids]
    .map((einsatzId) => {
      const e = nachId.get(einsatzId)
      const m = gemeldet.get(einsatzId)
      return {
        einsatzId,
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
