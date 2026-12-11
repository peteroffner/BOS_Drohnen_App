import type { Einsatz, EinsatzArt, Flug, FreigabeRegeln, Geraet, Pilot, QualifikationTyp } from '../db/types'
import { dauerMinuten } from './calc'
import { fmtZeit } from './format'

/**
 * Abgeleitete Kennzahlen. Alles wird aus den Einsätzen berechnet –
 * die Flugbuch-Daten sind die einzige Quelle der Wahrheit.
 */

export interface FlugZeile {
  einsatz: Einsatz
  flugId: string
  nr: number
  pilotId: string
  geraetId: string
  akkuId?: string
  start: string
  landung?: string
  minuten: number
  art: EinsatzArt
  /** der Flug selbst (Pilotwechsel, Startpunkt …) */
  flug?: Flug
}

type FlugZeiten = Pick<Flug, 'pilotId' | 'start' | 'landung' | 'pilotWechsel'>

/** Ein Abschnitt eines Flugs, in dem ein Pilot am Steuer war. */
export interface FlugAbschnitt {
  pilotId: string
  start: string
  /** leer = Flug läuft noch (letzter Abschnitt) */
  ende?: string
  /** ganze Minuten; die Abschnitte eines Flugs summieren sich exakt auf `dauerMinuten(start, landung)` */
  minuten: number
}

/**
 * Pilot am Steuer zum Zeitpunkt `zeit` (Standard: jetzt): der letzte Pilotwechsel bis dahin
 * (nach Zeit, nicht nach Array-Reihenfolge), sonst `flug.pilotId`.
 */
export function aktuellerPilotId(flug: Pick<Flug, 'pilotId' | 'pilotWechsel'>, zeit?: string): string {
  let pilot = flug.pilotId
  let t = ''
  for (const w of flug.pilotWechsel ?? []) {
    if (zeit !== undefined && w.zeit > zeit) continue
    if (w.zeit >= t) {
      pilot = w.pilotId
      t = w.zeit
    }
  }
  return pilot
}

/**
 * Zerlegt einen Flug in Abschnitte je Pilot. Wechsel werden auf [Start, Landung] begrenzt,
 * aufeinanderfolgende Abschnitte desselben Piloten zusammengelegt, Abschnitte ohne Dauer entfallen.
 * Ohne Pilotwechsel genau ein Abschnitt (alle Minuten beim Piloten des Flugs).
 */
export function flugAbschnitte(flug: FlugZeiten): FlugAbschnitt[] {
  const t0 = new Date(flug.start).getTime()
  const t1 = flug.landung ? new Date(flug.landung).getTime() : undefined
  const klemme = (t: number) => Math.max(t0, t1 !== undefined ? Math.min(t, t1) : t)
  const wechsel = [...(flug.pilotWechsel ?? [])]
    .filter((w) => w.pilotId && !Number.isNaN(new Date(w.zeit).getTime()))
    .map((w) => ({ t: klemme(new Date(w.zeit).getTime()), pilotId: w.pilotId }))
    .sort((a, b) => a.t - b.t)
  const roh: { pilotId: string; von: number; bis?: number }[] = []
  let aktuell = flug.pilotId
  let von = t0
  for (const w of wechsel) {
    if (w.pilotId === aktuell) continue
    roh.push({ pilotId: aktuell, von, bis: w.t })
    aktuell = w.pilotId
    von = w.t
  }
  roh.push({ pilotId: aktuell, von, bis: t1 })
  // Abschnitte ohne Dauer entfallen (z. B. Wechsel genau zum Start), aber nie alle
  let rest = roh.filter((a) => a.bis === undefined || a.bis > a.von)
  if (rest.length === 0) rest = [roh[roh.length - 1]]
  const merged: typeof rest = []
  for (const a of rest) {
    const l = merged[merged.length - 1]
    if (l && l.pilotId === a.pilotId) l.bis = a.bis
    else merged.push({ ...a })
  }
  // Minuten über kumulierte, gerundete Grenzen: Summe = Gesamtdauer des Flugs
  const rund = (t: number) => Math.round((t - t0) / 60000)
  // Landung vor/gleich Start: dauerMinuten = 0 -> auch kein Anteil
  const zaehlt = t1 === undefined || t1 > t0
  return merged.map((a) => ({
    pilotId: a.pilotId,
    start: new Date(a.von).toISOString(),
    ende: a.bis !== undefined ? new Date(a.bis).toISOString() : undefined,
    minuten: a.bis !== undefined && zaehlt ? rund(a.bis) - rund(a.von) : 0,
  }))
}

/** Minuten je beteiligtem Piloten (Reihenfolge des ersten Auftretens). Jeder Pilot zählt einmal als Flug. */
export function flugBeteiligte(flug: FlugZeiten): { pilotId: string; minuten: number }[] {
  const out: { pilotId: string; minuten: number }[] = []
  for (const a of flugAbschnitte(flug)) {
    const b = out.find((x) => x.pilotId === a.pilotId)
    if (b) b.minuten += a.minuten
    else out.push({ pilotId: a.pilotId, minuten: a.minuten })
  }
  return out
}

/** Anteil eines Piloten an einem Flug: beteiligt? und anteilige Minuten. */
export function pilotAnteil(flug: FlugZeiten, pilotId: string): { beteiligt: boolean; minuten: number } {
  const b = flugBeteiligte(flug).find((x) => x.pilotId === pilotId)
  return { beteiligt: !!b, minuten: b?.minuten ?? 0 }
}

/**
 * Pilotwechsel als Text „10:12 Pilot A → 10:25 Pilot B“ (Zeit = Beginn des Abschnitts);
 * leer, wenn der Flug keinen wirksamen Wechsel hat. `mitMinuten`: „… Pilot A (13 min) → …“ (nur gelandete Flüge).
 */
export function pilotwechselText(flug: FlugZeiten, name: (pilotId: string) => string, mitMinuten = false): string {
  const a = flugAbschnitte(flug)
  if (a.length < 2) return ''
  return a.map((x) => `${fmtZeit(x.start)} ${name(x.pilotId)}${mitMinuten && flug.landung ? ` (${x.minuten} min)` : ''}`).join(' → ')
}

/** Alle Flüge aller Einsätze als flache Liste (neueste zuerst). */
export function alleFluege(einsaetze: Einsatz[]): FlugZeile[] {
  const out: FlugZeile[] = []
  for (const e of einsaetze) {
    for (const f of e.fluege) {
      out.push({
        einsatz: e,
        flugId: f.id,
        nr: f.nr,
        pilotId: f.pilotId,
        geraetId: f.geraetId,
        akkuId: f.akkuId,
        start: f.start,
        landung: f.landung,
        minuten: dauerMinuten(f.start, f.landung),
        art: e.art,
        flug: f,
      })
    }
  }
  return out.sort((a, b) => b.start.localeCompare(a.start))
}

export interface Summe {
  fluege: number
  minuten: number
}

const leer = (): Summe => ({ fluege: 0, minuten: 0 })
const add = (s: Summe, m: number) => {
  s.fluege++
  s.minuten += m
}

export interface PilotStatistik {
  gesamt: Summe // inkl. vorerfasster Werte
  einsatz: Summe
  training: Summe // training + checkflug
  letzte90Tage: Summe
  letzte12Monate: Summe
  /** im Zeitraum laut Freigaberegeln */
  imRegelZeitraum: Summe
  letzterFlug?: string
  /** geraetId -> Summe */
  jeGeraet: Record<string, Summe>
}

export function pilotStatistik(
  pilot: Pilot,
  einsaetze: Einsatz[],
  regelZeitraumTage = 90,
  heute = new Date(),
): PilotStatistik {
  const tag = 86400000
  const t90 = heute.getTime() - 90 * tag
  const t365 = heute.getTime() - 365 * tag
  const tRegel = heute.getTime() - regelZeitraumTage * tag
  const s: PilotStatistik = {
    gesamt: { fluege: pilot.vorerfassteFluege ?? 0, minuten: pilot.vorerfassteMinuten ?? 0 },
    einsatz: leer(),
    training: leer(),
    letzte90Tage: leer(),
    letzte12Monate: leer(),
    imRegelZeitraum: leer(),
    jeGeraet: {},
  }
  for (const f of alleFluege(einsaetze)) {
    if (!f.landung) continue
    // Pilotwechsel: Zeit anteilig, jeder beteiligte Pilot zählt den Flug einmal
    const anteil = pilotAnteil(f.flug ?? f, pilot.id)
    if (!anteil.beteiligt) continue
    const min = anteil.minuten
    const t = new Date(f.start).getTime()
    add(s.gesamt, min)
    add(f.art === 'einsatz' ? s.einsatz : s.training, min)
    if (t >= t90) add(s.letzte90Tage, min)
    if (t >= t365) add(s.letzte12Monate, min)
    if (t >= tRegel) add(s.imRegelZeitraum, min)
    add((s.jeGeraet[f.geraetId] ??= leer()), min)
    if (!s.letzterFlug || f.start > s.letzterFlug) s.letzterFlug = f.start
  }
  return s
}

export type Ampel = 'gruen' | 'gelb' | 'rot'

export interface PilotStatus {
  ampel: Ampel
  /** Begründungen, warum nicht grün */
  gruende: string[]
}

export const QUALIFIKATION_LABEL: Record<QualifikationTyp, string> = {
  A1_A3: 'EU-Kompetenznachweis A1/A3',
  A2: 'EU-Fernpilotenzeugnis A2',
  STS: 'STS-Zeugnis',
  BOS_GRUND: 'BOS Drohnenausbildung Grundmodul',
  BOS_EINSATZ: 'BOS Drohnenausbildung Einsatzpilot',
  BOS_WAERMEBILD: 'Wärmebild / Thermografie',
  FUNK: 'Funk / Tetra',
  SONSTIGE: 'Sonstige',
}

const schlechter = (a: Ampel, b: Ampel): Ampel => (a === 'rot' || b === 'rot' ? 'rot' : a === 'gelb' || b === 'gelb' ? 'gelb' : 'gruen')

/** Ampel-Status „Einsatzpilot“ nach konfigurierbaren Freigaberegeln. */
export function pilotStatus(
  pilot: Pilot,
  einsaetze: Einsatz[],
  regeln: FreigabeRegeln,
  heute = new Date(),
): PilotStatus {
  let ampel: Ampel = 'gruen'
  const gruende: string[] = []
  const tag = 86400000
  const warnGrenze = heute.getTime() + regeln.warnungTageVorAblauf * tag
  const pruefeDatum = (bis: string | undefined, was: string) => {
    if (!bis) return
    const t = new Date(bis).getTime()
    if (t < heute.getTime()) {
      ampel = 'rot'
      gruende.push(`${was} abgelaufen`)
    } else if (t < warnGrenze) {
      ampel = schlechter(ampel, 'gelb')
      gruende.push(`${was} läuft bald ab`)
    }
  }

  if (!pilot.aktiv) return { ampel: 'rot', gruende: ['Pilot inaktiv'] }

  if (!pilot.freigabe.erteilt) {
    ampel = 'rot'
    gruende.push('Keine Freigabe als Einsatzpilot')
  } else {
    pruefeDatum(pilot.freigabe.gueltigBis, 'Freigabe')
  }

  for (const typ of regeln.pflichtQualifikationen) {
    const q = pilot.qualifikationen
      .filter((x) => x.typ === typ)
      .sort((a, b) => (b.gueltigBis ?? '9999').localeCompare(a.gueltigBis ?? '9999'))[0]
    if (!q) {
      ampel = 'rot'
      gruende.push(`${QUALIFIKATION_LABEL[typ]} fehlt`)
    } else {
      pruefeDatum(q.gueltigBis, QUALIFIKATION_LABEL[typ])
    }
  }

  if (regeln.mindestFluege > 0) {
    const st = pilotStatistik(pilot, einsaetze, regeln.zeitraumTage, heute)
    const n = st.imRegelZeitraum.fluege
    if (n < regeln.mindestFluege) {
      ampel = schlechter(ampel, 'gelb')
      gruende.push(`Flugpraxis: ${n} von ${regeln.mindestFluege} Flügen in ${regeln.zeitraumTage} Tagen`)
    }
  }

  return { ampel, gruende }
}

export interface GeraetStatistik {
  fluege: number
  minuten: number
  /** akkuId -> Zyklen (inkl. vorerfasster) */
  akkuZyklen: Record<string, number>
}

export function geraetStatistik(geraet: Geraet, einsaetze: Einsatz[]): GeraetStatistik {
  const s: GeraetStatistik = { fluege: 0, minuten: geraet.vorerfassteMinuten ?? 0, akkuZyklen: {} }
  for (const a of geraet.akkus) s.akkuZyklen[a.id] = a.vorerfassteZyklen ?? 0
  for (const f of alleFluege(einsaetze)) {
    if (f.geraetId !== geraet.id || !f.landung) continue
    s.fluege++
    s.minuten += f.minuten
    if (f.akkuId && f.akkuId in s.akkuZyklen) s.akkuZyklen[f.akkuId]++
  }
  return s
}
