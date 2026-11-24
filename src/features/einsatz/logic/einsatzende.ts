import type { Einsatz } from '../../../db/types'

/** Einsatzende (Schritt 6): Struktur ab 11/2026 und Anzeige der früheren Erfassung. */

export type Einsatzende = Einsatz['einsatzende']
export type EinsatzendeZeitKey = 'einsatzleiter' | 'flugdienst' | 'baz'

export const EINSATZENDE_LABEL: Record<EinsatzendeZeitKey, string> = {
  einsatzleiter: 'Abmeldung Einsatzleiter / Einsatzleitung',
  flugdienst: 'Abmeldung Luftfahrzeuge / Bereichseinsatzleitung Flugdienst',
  baz: 'Eingerückt / einsatzbereit an BAZ gemeldet',
}
export const FLUGDIENST_AKTIV_LABEL = 'Luftfahrzeuge / Bereichseinsatzleitung Flugdienst waren beteiligt'

/** Alte Struktur (bis 11/2026) – nur Anzeige, wenn Werte vorhanden */
export const EINSATZENDE_ALT_LABEL = {
  leitstelle: 'Abmeldung bei der Leitstelle',
  tower: 'Abmeldung beim Tower',
  andereLfz: 'Abmeldung bei anderen LFZ-Betreibern',
} as const

export interface EinsatzendeZeile {
  key: EinsatzendeZeitKey
  label: string
  zeit?: string
  /** „Eingerückt“ wird eingerückt dargestellt */
  eingerueckt?: boolean
}

/** Die aktuell relevanten Zeilen (Flugdienst nur, wenn beteiligt oder bereits erfasst). */
export function einsatzendeZeilen(ende: Einsatzende = {}): EinsatzendeZeile[] {
  const z: EinsatzendeZeile[] = [{ key: 'einsatzleiter', label: EINSATZENDE_LABEL.einsatzleiter, zeit: ende.einsatzleiter }]
  if (ende.flugdienstAktiv || ende.flugdienst) z.push({ key: 'flugdienst', label: EINSATZENDE_LABEL.flugdienst, zeit: ende.flugdienst })
  z.push({ key: 'baz', label: EINSATZENDE_LABEL.baz, zeit: ende.baz, eingerueckt: true })
  return z
}

/** Werte der früheren Erfassung (nur vorhandene). */
export function alteEinsatzendeEintraege(ende: Einsatzende = {}): { label: string; zeit: string }[] {
  return (Object.keys(EINSATZENDE_ALT_LABEL) as (keyof typeof EINSATZENDE_ALT_LABEL)[])
    .filter((k) => !!ende[k])
    .map((k) => ({ label: EINSATZENDE_ALT_LABEL[k], zeit: ende[k] as string }))
}

/** Erledigt: Einsatzleiter + BAZ; Flugdienst nur, wenn beteiligt. */
export function einsatzendeVollstaendig(ende: Einsatzende = {}): boolean {
  return !!ende.einsatzleiter && !!ende.baz && (!ende.flugdienstAktiv || !!ende.flugdienst)
}
