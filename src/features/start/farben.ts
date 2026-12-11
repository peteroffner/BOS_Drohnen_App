import type { KalenderFarbe } from './logik'

/** Farben wie im Kalender (reservierungen/KalenderPage.tsx): Badge-Klassen und Punkte */
const PILL: Record<string, string> = {
  'termin:uebung': 'bg-rot-700 text-white border border-rot-900',
  'termin:schulung': 'bg-rot-100 text-rot-900 border border-rot-500',
  'termin:besprechung': 'bg-anthrazit text-white border border-dunkel',
  'termin:wartung': 'bg-white text-anthrazit border-2 border-anthrazit',
  'termin:sonstiges': 'bg-flaeche text-rot-800 border border-rot-200',
  'reservierung:genehmigt': 'bg-ok text-white border border-ok',
  'reservierung:beantragt': 'bg-warn-bg text-warn border-[1.5px] border-dashed border-amber-600',
  'reservierung:ausgegeben': 'bg-blau text-white border border-blau',
  'reservierung:zurueck': 'bg-white text-anthrazit border border-gray-500',
  'reservierung:abgelehnt': 'bg-flaeche text-gray-500 border border-linie',
  'reservierung:storniert': 'bg-flaeche text-gray-500 border border-linie',
}

export const pillKlasse = (f: KalenderFarbe) => PILL[`${f.art}:${f.key}`] ?? PILL['termin:sonstiges']

/** Punkt im Mini-Kalender: gleiche Farbe/Form wie das Badge */
export const punktKlasse = (f: KalenderFarbe) => PILL[`${f.art}:${f.key}`]?.replace(/text-\S+/g, '') ?? 'bg-flaeche border border-rot-200'

export const FARBEN_LEGENDE: { label: string; farbe: KalenderFarbe }[] = [
  { label: 'Übung', farbe: { art: 'termin', key: 'uebung' } },
  { label: 'Schulung', farbe: { art: 'termin', key: 'schulung' } },
  { label: 'Reserviert', farbe: { art: 'reservierung', key: 'genehmigt' } },
  { label: 'Beantragt', farbe: { art: 'reservierung', key: 'beantragt' } },
  { label: 'Ausgegeben', farbe: { art: 'reservierung', key: 'ausgegeben' } },
]
