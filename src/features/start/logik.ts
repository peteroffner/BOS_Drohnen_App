import type { Ausleihe, Einsatz, EinsatzStatus, Geraet, Mangel, Pilot, Reservierung, Termin, FreigabeRegeln } from '../../db/types'
import { fmtDatum, fmtDatumZeit, pilotName } from '../../lib/format'
import { alleFluege, pilotStatus } from '../../lib/stats'
import { GERAET_STATUS_LABEL, laufenderFlug, rolleName } from '../einsatz/logic/einsatz'
import {
  amTag,
  anzeigeStatus,
  erinnerungen,
  istAktiv,
  lokalesDatum,
  termineAmTag,
  TERMIN_ART_LABEL,
  STATUS_LABEL as RES_STATUS_LABEL,
  ueberlappt,
  ZWECK_LABEL,
  type AnzeigeStatus,
  type KalenderTag,
} from '../reservierungen/logik'

/* ------------------------------------------------------------ laufende Einsätze */

export type SchrittZustand = 'erledigt' | 'aktuell' | 'offen'
export const SCHRITTE = ['Vorbereitung', 'Einsatz', 'Nachbereitung', 'Abschluss'] as const

/** Schrittleiste nach Einsatz-Status: vorbereitung → laufend (Einsatz) → nachbereitung → abgeschlossen */
export function einsatzSchritte(status: EinsatzStatus): { name: string; zustand: SchrittZustand }[] {
  const idx: Record<EinsatzStatus, number> = { vorbereitung: 0, laufend: 1, nachbereitung: 2, abgeschlossen: 4 }
  const aktuell = idx[status]
  return SCHRITTE.map((name, i) => ({ name, zustand: i < aktuell ? 'erledigt' : i === aktuell ? 'aktuell' : 'offen' }))
}

export const laufendeEinsaetze = (einsaetze: Einsatz[]): Einsatz[] =>
  einsaetze.filter((e) => e.status !== 'abgeschlossen').sort((a, b) => b.datum.localeCompare(a.datum))

/** Namen aller Piloten des Einsatzes (verantwortlicher zuerst, ohne Doppelte) */
export function einsatzPilotenNamen(e: Pick<Einsatz, 'rollen'>): string[] {
  const namen = [e.rollen.pilot, ...(e.rollen.weiterePiloten ?? [])].map(rolleName).filter(Boolean)
  return [...new Set(namen)]
}

/** Namen der Geräte des Einsatzes (laufender Flug zuerst) */
export function einsatzGeraeteNamen(e: Pick<Einsatz, 'geraetIds' | 'fluege'>, geraete: Pick<Geraet, 'id' | 'name'>[]): string[] {
  const ids = [laufenderFlug(e)?.geraetId, ...e.geraetIds].filter((x): x is string => !!x)
  return [...new Set(ids)].map((id) => geraete.find((g) => g.id === id)?.name).filter((n): n is string => !!n)
}

/* ------------------------------------------------------------ Kennzahlen */

export interface Kennzahlen {
  einsaetze: number
  /** davon Trainingsflüge */
  uebungen: number
  fluege: number
  minuten: number
  /** Ø Minuten je Flug (0 ohne Flüge) */
  minutenJeFlug: number
  /** Flugminuten im aktuellen Monat */
  minutenMonat: number
}

export function kennzahlen(einsaetze: Einsatz[], jetzt = new Date()): Kennzahlen {
  const jahr = jetzt.getFullYear()
  const fluege = alleFluege(einsaetze).filter((f) => f.landung && new Date(f.start).getFullYear() === jahr)
  const minuten = fluege.reduce((s, f) => s + f.minuten, 0)
  const imJahr = einsaetze.filter((e) => new Date(e.datum).getFullYear() === jahr)
  const monat = jetzt.getMonth()
  return {
    einsaetze: imJahr.length,
    uebungen: imJahr.filter((e) => e.art === 'training').length,
    fluege: fluege.length,
    minuten,
    minutenJeFlug: fluege.length ? Math.round(minuten / fluege.length) : 0,
    minutenMonat: fluege.filter((f) => new Date(f.start).getMonth() === monat).reduce((s, f) => s + f.minuten, 0),
  }
}

/* ------------------------------------------------------------ Einsatzbereitschaft */

export type BereitStatus = 'bereit' | 'im_einsatz' | 'verliehen' | 'eingeschraenkt' | 'nicht_bereit'

export const BEREIT_LABEL: Record<BereitStatus, string> = {
  bereit: 'bereit',
  im_einsatz: 'im Einsatz',
  verliehen: 'verliehen',
  eingeschraenkt: 'eingeschränkt',
  nicht_bereit: 'nicht einsatzbereit',
}

export interface BereitZeile {
  geraet: Geraet
  status: BereitStatus
  detail: string
}

const maengelText = (n: number) => `${n} ${n === 1 ? 'offener Mangel' : 'offene Mängel'}`

/** Eine Ampelzeile je Gerät (alle `Geraet` sind Drohnen, Zubehör hängt als Unterliste daran) */
export function bereitschaft(geraete: Geraet[], einsaetze: Einsatz[], ausleihen: Ausleihe[], maengel: Mangel[]): BereitZeile[] {
  const imEinsatz = new Set<string>()
  for (const e of einsaetze) {
    if (e.status === 'abgeschlossen') continue
    const flug = laufenderFlug(e)
    if (flug) imEinsatz.add(flug.geraetId)
    if (e.status === 'laufend') e.geraetIds.forEach((id) => imEinsatz.add(id))
  }
  const verliehen = new Map(ausleihen.filter((a) => a.status === 'verliehen').map((a) => [a.geraetId, a]))
  return geraete.map((g) => {
    const offene = maengel.filter((m) => m.geraetId === g.id && !m.behobenAm).length
    const mangel = offene > 0 ? maengelText(offene) : ''
    const leihe = verliehen.get(g.id)
    if (g.status === 'ausser_dienst') return { geraet: g, status: 'nicht_bereit', detail: [GERAET_STATUS_LABEL[g.status], mangel].filter(Boolean).join(' · ') }
    if (imEinsatz.has(g.id)) return { geraet: g, status: 'im_einsatz', detail: 'in laufendem Einsatz' }
    if (leihe) return { geraet: g, status: 'verliehen', detail: `bei ${leihe.empfaenger} seit ${fmtDatum(leihe.ausgabeZeit)}` }
    if (g.status === 'wartung' || offene > 0) return { geraet: g, status: 'eingeschraenkt', detail: [g.status === 'wartung' ? GERAET_STATUS_LABEL.wartung : '', mangel].filter(Boolean).join(' · ') }
    return { geraet: g, status: 'bereit', detail: g.payload || [g.hersteller, g.modell].filter(Boolean).join(' ') }
  })
}

/* ------------------------------------------------------------ Termine & Reservierungen */

export type KalenderFarbe = { art: 'termin'; key: Termin['art'] } | { art: 'reservierung'; key: AnzeigeStatus }

export interface KalenderEintrag {
  key: string
  /** Anzeigetag (lokal YYYY-MM-DD): Beginn, bei bereits laufenden Einträgen heute */
  tag: string
  sortierung: string
  titel: string
  zeit: string
  badge: string
  farbe: KalenderFarbe
}

const hm = (iso: string) => new Date(iso).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })
const kurzTag = (iso: string) => new Date(iso).toLocaleDateString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace(',', '')

/** „09:00 – 12:00“, „ganztägig“, „bis Di 15.12. 10:00“ */
export function zeitKurz(von: string, bis: string, ganztaegig = false): string {
  const letzterTagIso = new Date(new Date(bis).getTime() - 1).toISOString()
  const gleicherTag = lokalesDatum(new Date(von)) === lokalesDatum(new Date(ganztaegig ? letzterTagIso : bis))
  if (ganztaegig) return gleicherTag ? 'ganztägig' : `bis ${kurzTag(letzterTagIso)} · ganztägig`
  return gleicherTag ? `${hm(von)} – ${hm(bis)}` : `ab ${hm(von)} · bis ${kurzTag(bis)} ${hm(bis)}`
}

function fensterStart(jetzt: Date) {
  return new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate())
}

/** Termine + aktive Reservierungen (beantragt/genehmigt/ausgegeben) der nächsten `tage` Tage, nach Beginn sortiert */
export function kalenderEintraege(
  termine: Termin[],
  reservierungen: Reservierung[],
  ausleihen: Pick<Ausleihe, 'id' | 'status'>[],
  geraete: Pick<Geraet, 'id' | 'name'>[],
  jetzt = new Date(),
  tage = 14,
): KalenderEintrag[] {
  const s = fensterStart(jetzt)
  const fenster = { von: s.toISOString(), bis: new Date(s.getFullYear(), s.getMonth(), s.getDate() + tage).toISOString() }
  const heute = s.getTime()
  const anzeigeTag = (von: string) => lokalesDatum(new Date(Math.max(new Date(von).getTime(), heute)))
  const aus: KalenderEintrag[] = []
  for (const t of termine) {
    if (!ueberlappt(t, fenster)) continue
    aus.push({
      key: 't' + t.id,
      tag: anzeigeTag(t.von),
      sortierung: t.von,
      titel: t.titel,
      zeit: [zeitKurz(t.von, t.bis, t.ganztaegig), t.ort].filter(Boolean).join(' · '),
      badge: TERMIN_ART_LABEL[t.art],
      farbe: { art: 'termin', key: t.art },
    })
  }
  for (const r of reservierungen) {
    const st = anzeigeStatus(r, ausleihen)
    if (!istAktiv(st) || !ueberlappt(r, fenster)) continue
    const gname = geraete.find((g) => g.id === r.geraetId)?.name ?? 'Gerät'
    aus.push({
      key: 'r' + r.id,
      tag: anzeigeTag(r.von),
      sortierung: r.von,
      titel: `${gname} · ${r.organisation || ZWECK_LABEL[r.zweck]}`,
      zeit: `${zeitKurz(r.von, r.bis)}${st === 'beantragt' ? ' · wartet auf Freigabe' : ''}`,
      badge: RES_STATUS_LABEL[st],
      farbe: { art: 'reservierung', key: st },
    })
  }
  return aus.sort((a, b) => a.sortierung.localeCompare(b.sortierung))
}

/** Farbpunkte je Kalendertag (für den Mini-Monatskalender), höchstens `max` je Tag */
export function punkteJeTag(
  tage: KalenderTag[],
  termine: Termin[],
  reservierungen: Reservierung[],
  ausleihen: Pick<Ausleihe, 'id' | 'status'>[],
  max = 3,
): Map<string, KalenderFarbe[]> {
  const aktive = reservierungen.filter((r) => istAktiv(anzeigeStatus(r, ausleihen)))
  const m = new Map<string, KalenderFarbe[]>()
  for (const t of tage) {
    const punkte: KalenderFarbe[] = [
      ...termineAmTag(t.datum, termine).map((x): KalenderFarbe => ({ art: 'termin', key: x.art })),
      ...amTag(t.datum, aktive).map((x): KalenderFarbe => ({ art: 'reservierung', key: anzeigeStatus(x, ausleihen) })),
    ]
    if (punkte.length) m.set(t.datum, punkte.slice(0, max))
  }
  return m
}

/* ------------------------------------------------------------ Hinweise */

export type Stufe = 'rot' | 'gelb' | 'info'
export interface Hinweis {
  key: string
  stufe: Stufe
  icon: 'pilot' | 'geraet' | 'kalender'
  titel: string
  text: string
  to: string
  link: string
}

const RANG: Record<Stufe, number> = { rot: 0, gelb: 1, info: 2 }

export interface HinweisEingabe {
  piloten: Pilot[]
  einsaetze: Einsatz[]
  regeln: FreigabeRegeln
  geraete: Geraet[]
  maengel: Mangel[]
  ausleihen: Ausleihe[]
  reservierungen: Reservierung[]
  darfEntscheiden: boolean
  jetzt?: Date
}

/** Alle Hinweise der Startseite, dringendste zuerst (rot vor gelb vor Info), sonst stabile Reihenfolge */
export function hinweise(d: HinweisEingabe): Hinweis[] {
  const jetzt = d.jetzt ?? new Date()
  const gName = (id: string) => d.geraete.find((g) => g.id === id)?.name ?? 'Gerät'
  const aus: Hinweis[] = []

  const e = erinnerungen(d.reservierungen, d.ausleihen, jetzt)
  for (const a of e.rueckgabeUeberfaellig)
    aus.push({ key: 'r' + a.id, stufe: 'rot', icon: 'kalender', titel: 'Rückgabe überfällig', text: `${gName(a.geraetId)} bei ${a.empfaenger} – geplant bis ${fmtDatumZeit(a.geplanteRueckgabe)}`, to: `/geraete/${a.geraetId}?tab=verleih`, link: 'Verleih' })
  if (d.darfEntscheiden && e.offeneAntraege.length)
    aus.push({ key: 'antraege', stufe: 'gelb', icon: 'kalender', titel: e.offeneAntraege.length === 1 ? '1 Antrag wartet auf Freigabe' : `${e.offeneAntraege.length} Anträge warten auf Freigabe`, text: 'Reservierungen warten auf Freigabe.', to: '/kalender', link: 'Prüfen' })
  for (const r of e.nichtAusgegeben)
    aus.push({ key: 'n' + r.id, stufe: 'gelb', icon: 'kalender', titel: 'Reservierung begonnen, nicht ausgegeben', text: `${gName(r.geraetId)} → ${r.organisation || ZWECK_LABEL[r.zweck]} seit ${fmtDatumZeit(r.von)} – Ausgabe starten oder stornieren?`, to: '/kalender', link: 'Kalender' })
  for (const r of e.ausgabeHeute)
    aus.push({ key: 'h' + r.id, stufe: 'info', icon: 'kalender', titel: 'Ausgabe heute geplant', text: `${gName(r.geraetId)} → ${r.organisation || ZWECK_LABEL[r.zweck]}, ${fmtDatumZeit(r.von)} – ${fmtDatumZeit(r.bis)}`, to: '/kalender', link: 'Kalender' })

  for (const p of d.piloten.filter((x) => x.aktiv)) {
    const s = pilotStatus(p, d.einsaetze, d.regeln, jetzt)
    if (s.ampel === 'gruen') continue
    aus.push({ key: 'p' + p.id, stufe: s.ampel === 'rot' ? 'rot' : 'gelb', icon: 'pilot', titel: `${pilotName(p)} – Freigabe ${s.ampel === 'rot' ? 'rot' : 'gelb'}`, text: s.gruende.join(' · '), to: `/piloten/${p.id}`, link: 'Pilot' })
  }

  const verliehen = new Map(d.ausleihen.filter((a) => a.status === 'verliehen').map((a) => [a.geraetId, a]))
  for (const g of d.geraete) {
    const offene = d.maengel.filter((m) => m.geraetId === g.id && !m.behobenAm).length
    const leihe = verliehen.get(g.id)
    if (!offene && g.status === 'einsatzbereit' && !leihe) continue
    const teile = [
      g.status !== 'einsatzbereit' ? GERAET_STATUS_LABEL[g.status] : '',
      leihe ? `verliehen an ${leihe.empfaenger} seit ${fmtDatum(leihe.ausgabeZeit)}` : '',
      offene ? maengelText(offene) : '',
    ].filter(Boolean)
    aus.push({ key: 'g' + g.id, stufe: g.status === 'ausser_dienst' ? 'rot' : 'gelb', icon: 'geraet', titel: `${g.name}${offene ? ' – Mangel offen' : ''}`, text: teile.join(' · '), to: `/geraete/${g.id}`, link: 'Gerät' })
  }
  return aus.map((h, i) => ({ h, i })).sort((a, b) => RANG[a.h.stufe] - RANG[b.h.stufe] || a.i - b.i).map((x) => x.h)
}

/* ------------------------------------------------------------ Begrüßung */

export function begruessung(jetzt: Date): string {
  const h = jetzt.getHours()
  return h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend'
}

export const langesDatum = (jetzt: Date) => jetzt.toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
