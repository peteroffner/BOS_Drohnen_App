/** Spalten der Flugbuch-Tabelle: Breiten (automatisch oder selbst eingestellt) und Sichtbarkeit, je Gerät gespeichert. */

export interface SpaltenDef {
  id: SpaltenId
  label: string
  /** Grenzen der automatischen Breite in px */
  min: number
  max: number
  /** Inhalt nicht umbrechen (Datum, Zeiten, Zahlen …) */
  nowrap?: boolean
  rechts?: boolean
  /** kann nicht ausgeblendet werden */
  fest?: boolean
}

export const SPALTEN_IDS = [
  'nr', 'datum', 'pilot', 'geraet', 'einsatzort', 'startpunkt', 'start', 'landung', 'dauer',
  'durchfuehrung', 'payload', 'art', 'beschreibung', 'einsatzleiter', 'unfall', 'bemerkungen',
] as const
export type SpaltenId = (typeof SPALTEN_IDS)[number]

export const SPALTEN: SpaltenDef[] = [
  { id: 'nr', label: '#', min: 60, max: 80, nowrap: true, rechts: true, fest: true },
  { id: 'datum', label: 'Datum', min: 100, max: 110, nowrap: true },
  { id: 'pilot', label: 'Pilot', min: 120, max: 220 },
  { id: 'geraet', label: 'Gerät', min: 80, max: 180 },
  { id: 'einsatzort', label: 'Einsatzort', min: 110, max: 220 },
  { id: 'startpunkt', label: 'Startpunkt', min: 100, max: 200 },
  { id: 'start', label: 'Start', min: 68, max: 80, nowrap: true },
  { id: 'landung', label: 'Landung', min: 90, max: 100, nowrap: true },
  { id: 'dauer', label: 'Dauer', min: 76, max: 100, nowrap: true, rechts: true },
  { id: 'durchfuehrung', label: 'Durchführung', min: 128, max: 150 },
  { id: 'payload', label: 'Payload', min: 90, max: 180 },
  { id: 'art', label: 'Einsatz / Ausbildung', min: 190, max: 200 },
  { id: 'beschreibung', label: 'Beschreibung', min: 140, max: 320 },
  { id: 'einsatzleiter', label: 'Einsatzleiter', min: 130, max: 240 },
  { id: 'unfall', label: 'Unfall', min: 76, max: 80, nowrap: true },
  { id: 'bemerkungen', label: 'Bemerkungen', min: 140, max: 320 },
]

/** Grenzen für selbst eingestellte Breiten */
export const BREITE_MIN = 60
export const BREITE_MAX = 800
export const SPEICHER_SCHLUESSEL = 'bos.flugbuch.spalten.v1'

export interface SpaltenEinstellung {
  /** nur selbst eingestellte Breiten; alle anderen sind automatisch */
  breiten: Partial<Record<SpaltenId, number>>
  ausgeblendet: SpaltenId[]
}

export const STANDARD: SpaltenEinstellung = { breiten: {}, ausgeblendet: [] }

export const begrenzeBreite = (px: number) => Math.round(Math.min(BREITE_MAX, Math.max(BREITE_MIN, px)))

/** Automatische Breite nach dem längsten Inhalt, innerhalb der Grenzen der Spalte. */
export function autoBreite(s: SpaltenDef, texte: string[]): number {
  const laengster = texte.reduce((n, t) => Math.max(n, t.length), 0)
  return Math.round(Math.min(s.max, Math.max(s.min, laengster * 8 + 20)))
}

/** Liest gespeicherte Einstellungen; Unbekanntes und Unsinniges wird verworfen. */
export function leseEinstellung(roh: string | null): SpaltenEinstellung {
  if (!roh) return STANDARD
  let d: unknown
  try {
    d = JSON.parse(roh)
  } catch {
    return STANDARD
  }
  if (!d || typeof d !== 'object') return STANDARD
  const { breiten, ausgeblendet } = d as { breiten?: unknown; ausgeblendet?: unknown }
  const ergebnis: SpaltenEinstellung = { breiten: {}, ausgeblendet: [] }
  for (const s of SPALTEN) {
    const b = breiten && typeof breiten === 'object' && Object.hasOwn(breiten, s.id) ? (breiten as Record<string, unknown>)[s.id] : undefined
    if (typeof b === 'number' && b >= BREITE_MIN && b <= BREITE_MAX) ergebnis.breiten[s.id] = Math.round(b)
    if (!s.fest && Array.isArray(ausgeblendet) && ausgeblendet.includes(s.id)) ergebnis.ausgeblendet.push(s.id)
  }
  return ergebnis
}

export function ladeEinstellung(): SpaltenEinstellung {
  try {
    return leseEinstellung(localStorage.getItem(SPEICHER_SCHLUESSEL))
  } catch {
    return STANDARD // Speicher gesperrt
  }
}

export function speichereEinstellung(e: SpaltenEinstellung) {
  try {
    if (!Object.keys(e.breiten).length && !e.ausgeblendet.length) localStorage.removeItem(SPEICHER_SCHLUESSEL)
    else localStorage.setItem(SPEICHER_SCHLUESSEL, JSON.stringify(e))
  } catch {
    /* Speicher voll oder gesperrt: Einstellung gilt nur bis zum Neuladen */
  }
}

export function mitBreite(e: SpaltenEinstellung, id: SpaltenId, px: number): SpaltenEinstellung {
  return { ...e, breiten: { ...e.breiten, [id]: begrenzeBreite(px) } }
}

export function ohneBreite(e: SpaltenEinstellung, id: SpaltenId): SpaltenEinstellung {
  const breiten = { ...e.breiten }
  delete breiten[id]
  return { ...e, breiten }
}

export function mitSichtbarkeit(e: SpaltenEinstellung, id: SpaltenId, sichtbar: boolean): SpaltenEinstellung {
  if (SPALTEN.find((s) => s.id === id)?.fest) return e
  const rest = e.ausgeblendet.filter((x) => x !== id)
  return { ...e, ausgeblendet: sichtbar ? rest : [...rest, id] }
}
