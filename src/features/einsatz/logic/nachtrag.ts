import type { Einsatz } from '../../../db/types'
import { fmtDatumZeit } from '../../../lib/format'

/** Nachtrag eines vergessenen Flugs: Prüfung von Datum, Start- und Landezeit. */

export const NACHTRAG_MAX_MINUTEN = 4 * 60
export const NACHTRAG_WARN_MINUTEN = 60

export interface NachtragZeiten {
  startIso?: string
  landIso?: string
  minuten?: number
  /** verhindert das Speichern */
  fehler?: string
  /** nur Hinweise, kein Blocker */
  warnungen: string[]
}

type ZeitraumDaten = Pick<Einsatz, 'datum' | 'einsatzende' | 'abgeschlossenAm'>

/** Ende des Einsatzes: letzte Abmeldung/Meldung, sonst Abschlusszeit, sonst „jetzt“. */
export function einsatzEndeMs(e: ZeitraumDaten, jetztMs: number): number {
  const z = e.einsatzende
  const zeiten = [z.einsatzleiter, z.flugdienst, z.baz, z.leitstelle, z.tower, z.andereLfz]
    .map((t) => (t ? Date.parse(t) : NaN))
    .filter((t) => Number.isFinite(t))
  if (zeiten.length) return Math.max(...zeiten)
  return e.abgeschlossenAm ? Date.parse(e.abgeschlossenAm) : jetztMs
}

/** `datum` = yyyy-mm-dd, `start`/`landung` = hh:mm (Ortszeit). Landung vor der Startzeit = Folgetag. */
export function pruefeNachtrag(e: ZeitraumDaten, datum: string, start: string, landung: string, jetztMs: number = Date.now()): NachtragZeiten {
  const warnungen: string[] = []
  const s = new Date(`${datum}T${start}`)
  const l = new Date(`${datum}T${landung}`)
  const startIso = datum && start && !Number.isNaN(s.getTime()) ? s.toISOString() : undefined
  if (!datum) return { fehler: 'Datum fehlt', warnungen }
  if (!startIso) return { fehler: 'Startzeit fehlt', warnungen }
  if (!landung || Number.isNaN(l.getTime())) return { startIso, fehler: 'Landezeit fehlt', warnungen }
  if (l.getTime() === s.getTime()) return { startIso, fehler: 'Die Landung muss nach dem Start liegen', warnungen }
  const folgetag = l < s
  if (folgetag) l.setDate(l.getDate() + 1)
  const landIso = l.toISOString()
  const minuten = Math.round((l.getTime() - s.getTime()) / 60000)
  const basis = { startIso, landIso, minuten }
  if (minuten > NACHTRAG_MAX_MINUTEN) {
    return { ...basis, fehler: folgetag ? 'Die Landung muss nach dem Start liegen' : 'Ein Flug darf höchstens 4 Stunden dauern', warnungen }
  }
  if (l.getTime() > jetztMs) return { ...basis, fehler: 'Die Landung liegt in der Zukunft – nachtragen lassen sich nur beendete Flüge', warnungen }
  if (folgetag) warnungen.push('Die Landung liegt am Folgetag.')
  if (minuten > NACHTRAG_WARN_MINUTEN) warnungen.push(`Ungewöhnlich lange Flugdauer (${minuten} min).`)
  // Eingaben sind minutengenau – Grenzen ebenfalls auf die Minute runden
  const minute = (t: number) => Math.floor(t / 60000) * 60000
  const beginn = minute(Date.parse(e.datum))
  const ende = minute(einsatzEndeMs(e, jetztMs))
  if (s.getTime() < beginn || l.getTime() > ende) {
    warnungen.push(`Außerhalb des Einsatzzeitraums (${fmtDatumZeit(e.datum)} bis ${fmtDatumZeit(new Date(ende).toISOString())}).`)
  }
  return { ...basis, warnungen }
}
