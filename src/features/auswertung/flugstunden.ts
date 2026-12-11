import type { Einsatz, EinsatzArt, FreigabeRegeln, Geraet, Pilot, Qualifikation } from '../../db/types'
import { alleFluege, flugBeteiligte, pilotStatistik, pilotStatus, QUALIFIKATION_LABEL, type Ampel, type Summe } from '../../lib/stats'
import type { PilotZeile } from './auswertung'

/**
 * Flugstunden je Pilot (Auswertung, PDF „Flugstundennachweis“).
 * Maßgeblich sind die Piloten am Steuer des Flugs (`flug.pilotId` + `flug.pilotWechsel`) – nicht die Rollen
 * des Einsatzes. Bei einem Pilotwechsel zählt die Flugzeit anteilig je Pilot, der Flug für jeden Beteiligten.
 */

export interface PilotFlug {
  flugId: string
  einsatzId: string
  /** ISO */
  start: string
  landung: string
  /** Minuten dieses Piloten (bei Pilotwechsel nur sein Anteil) */
  minuten: number
  /** Dauer des gesamten Flugs */
  gesamtMinuten: number
  /** Flug mit Pilotwechsel: `minuten` ist nur der Anteil */
  geteilt: boolean
  art: EinsatzArt
  geraet: string
  ort: string
  /** Kurzbezeichnung des Einsatzes (Grund/Beschreibung) */
  bezeichnung: string
}

export interface SummenZeile {
  fluege: number
  minuten: number
  minutenEinsatz: number
  minutenTraining: number
  fluegeEinsatz: number
  fluegeTraining: number
}

/** Summenzeile der Pilotentabelle (alle Piloten im Zeitraum). */
export function pilotSumme(zeilen: PilotZeile[]): SummenZeile {
  const s: SummenZeile = { fluege: 0, minuten: 0, minutenEinsatz: 0, minutenTraining: 0, fluegeEinsatz: 0, fluegeTraining: 0 }
  for (const z of zeilen) {
    s.fluege += z.fluege
    s.minuten += z.minuten
    s.minutenEinsatz += z.minutenEinsatz
    s.minutenTraining += z.minutenTraining
    s.fluegeEinsatz += z.fluegeEinsatz
    s.fluegeTraining += z.fluegeTraining
  }
  return s
}

const geraetText = (g?: Geraet) => (g ? `${g.name}${g.registrierungsnummer ? ` (${g.registrierungsnummer})` : ''}` : 'unbekannt')

/** Abgeschlossene Flüge (mit Landung), an denen der Pilot beteiligt war, chronologisch (älteste zuerst). */
export function pilotFluege(pilotId: string, einsaetze: Einsatz[], geraete: Geraet[]): PilotFlug[] {
  const gMap = new Map(geraete.map((g) => [g.id, g]))
  return alleFluege(einsaetze)
    .filter((f) => !!f.landung)
    .map((f) => ({ f, beteiligte: flugBeteiligte(f.flug ?? f) }))
    .filter(({ beteiligte }) => beteiligte.some((b) => b.pilotId === pilotId))
    .sort((a, b) => a.f.start.localeCompare(b.f.start))
    .map(({ f, beteiligte }) => ({
      flugId: f.flugId,
      einsatzId: f.einsatz.id,
      start: f.start,
      landung: f.landung!,
      minuten: beteiligte.find((b) => b.pilotId === pilotId)!.minuten,
      gesamtMinuten: f.minuten,
      geteilt: beteiligte.length > 1,
      art: f.art,
      geraet: geraetText(gMap.get(f.geraetId)),
      ort: [f.einsatz.fluggebiet, f.einsatz.gemeinde].filter(Boolean).join(', '),
      bezeichnung: f.einsatz.beschreibung || f.einsatz.grund || '',
    }))
}

export interface QualiZeile {
  bezeichnung: string
  nummer: string
  erworbenAm?: string
  gueltigBis?: string
  status: 'gueltig' | 'bald' | 'abgelaufen' | 'unbefristet'
}

export interface PilotNachweis {
  pilot: Pilot
  fluege: PilotFlug[]
  /** im Zeitraum (nur App-Flüge) */
  summe: Summe
  einsatz: Summe
  /** Training + Checkflug */
  training: Summe
  /** vor Einführung der App erfasst (nicht zeitraumbezogen) */
  vorerfasst: Summe
  /** alle App-Flüge + vorerfasste, unabhängig vom Zeitraum */
  gesamtLaufend: Summe
  qualifikationen: QualiZeile[]
  ampel: Ampel
  gruende: string[]
}

function qualiZeile(q: Qualifikation, heute: Date, warnTage: number): QualiZeile {
  const t = q.gueltigBis ? new Date(q.gueltigBis).getTime() : undefined
  const status: QualiZeile['status'] =
    t === undefined ? 'unbefristet' : t < heute.getTime() ? 'abgelaufen' : t < heute.getTime() + warnTage * 86400000 ? 'bald' : 'gueltig'
  return {
    bezeichnung: q.typ === 'SONSTIGE' && q.bezeichnung ? q.bezeichnung : `${QUALIFIKATION_LABEL[q.typ]}${q.bezeichnung ? ` – ${q.bezeichnung}` : ''}`,
    nummer: q.nummer ?? '',
    erworbenAm: q.erworbenAm,
    gueltigBis: q.gueltigBis,
    status,
  }
}

/**
 * Nachweis je Pilot für den Zeitraum.
 * @param imZeitraum Einsätze im Zeitraum (siehe einsaetzeImZeitraum)
 * @param alle alle Einsätze (für Status und laufende Gesamtsumme)
 * @param pilotId nur dieser Pilot; sonst alle aktiven Piloten und alle mit Flügen im Zeitraum
 */
export function flugstundenNachweis(
  piloten: Pilot[],
  alle: Einsatz[],
  imZeitraum: Einsatz[],
  geraete: Geraet[],
  regeln: FreigabeRegeln,
  pilotId?: string,
  heute = new Date(),
): PilotNachweis[] {
  const auswahl = pilotId ? piloten.filter((p) => p.id === pilotId) : piloten
  return auswahl
    .map((pilot): PilotNachweis => {
      const fluege = pilotFluege(pilot.id, imZeitraum, geraete)
      const einsatz: Summe = { fluege: 0, minuten: 0 }
      const training: Summe = { fluege: 0, minuten: 0 }
      for (const f of fluege) {
        const s = f.art === 'einsatz' ? einsatz : training
        s.fluege++
        s.minuten += f.minuten
      }
      const st = pilotStatus(pilot, alle, regeln, heute)
      return {
        pilot,
        fluege,
        summe: { fluege: einsatz.fluege + training.fluege, minuten: einsatz.minuten + training.minuten },
        einsatz,
        training,
        vorerfasst: { fluege: pilot.vorerfassteFluege ?? 0, minuten: pilot.vorerfassteMinuten ?? 0 },
        gesamtLaufend: pilotStatistik(pilot, alle, regeln.zeitraumTage, heute).gesamt,
        qualifikationen: [...pilot.qualifikationen]
          .sort((a, b) => QUALIFIKATION_LABEL[a.typ].localeCompare(QUALIFIKATION_LABEL[b.typ], 'de'))
          .map((q) => qualiZeile(q, heute, regeln.warnungTageVorAblauf)),
        ampel: st.ampel,
        gruende: st.gruende,
      }
    })
    .filter((n) => pilotId || n.pilot.aktiv || n.fluege.length > 0)
    .sort((a, b) => a.pilot.nachname.localeCompare(b.pilot.nachname, 'de') || a.pilot.vorname.localeCompare(b.pilot.vorname, 'de'))
}
