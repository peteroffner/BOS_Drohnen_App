import type { FlugbuchZeile } from './flugbuchZeilen'

/**
 * Schutz vor CSV/Formel-Injection: Text, der mit = + - @ Tab oder CR beginnt, wird von Excel/LibreOffice
 * als Formel ausgeführt. Ein vorangestelltes ' macht daraus Text. Zahlen (number) bleiben unberührt.
 */
export function formelSchutz(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
}

/** Feld für CSV (Excel AT: Semikolon) maskieren. */
export function csvFeld(v: string | number | null | undefined): string {
  if (v == null) return ''
  const s = typeof v === 'number' ? String(v).replace('.', ',') : formelSchutz(v)
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV mit Semikolon, CRLF und UTF-8-BOM (damit Excel Umlaute korrekt erkennt). */
export function csvText(kopf: string[], zeilen: (string | number | null | undefined)[][]): string {
  const rows = [kopf, ...zeilen].map((r) => r.map(csvFeld).join(';'))
  return '﻿' + rows.join('\r\n') + '\r\n'
}

export const FLUGBUCH_CSV_KOPF = [
  'Nr.',
  'Datum',
  'Pilot',
  'Pilotwechsel',
  'Gerät',
  'Einsatzort',
  'Startpunkt',
  'Start',
  'Landung',
  'Dauer (h:mm)',
  'Dauer (min)',
  'Durchführung',
  'Payload',
  'Einsatz/Ausbildung',
  'Beschreibung',
  'Gesamt-Einsatzleiter',
  'Einsatzleiter Drohne',
  'Unfall',
  'Unfallmeldung',
  'Bemerkungen',
]

export function flugbuchCsv(zeilen: FlugbuchZeile[]): string {
  return csvText(
    FLUGBUCH_CSV_KOPF,
    zeilen.map((z) => [
      z.nr,
      z.datum,
      z.pilot,
      z.pilotwechsel,
      z.geraet,
      z.einsatzort,
      z.startpunkt,
      z.start,
      z.landung,
      z.dauer.replace(' h', ''),
      z.minuten,
      z.durchfuehrung,
      z.payload,
      z.art,
      z.beschreibung,
      z.gesamtEinsatzleiter,
      z.einsatzleiterDrohne,
      z.unfall,
      z.unfallMeldung,
      z.bemerkungen,
    ]),
  )
}
