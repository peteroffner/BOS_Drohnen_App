/**
 * Wetter der Lageansicht (Open-Meteo): reine Logik ohne React und ohne Netzwerkzugriff.
 * Antworten sind fremde Daten und werden vollständig geprüft.
 */
import type { GeoPunkt, LageObjekt } from '../../db/types'
import type { LageTeam } from './logik'

export const WETTER_URL = 'https://api.open-meteo.com/v1/forecast'
export const CACHE_MS = 10 * 60_000
export const TIMEOUT_MS = 8_000

export type OrtQuelle = 'lage' | 'teams' | 'objekte' | 'geraet'
export const ORT_LABEL: Record<OrtQuelle, string> = { lage: 'Lage', teams: 'Teams', objekte: 'Lagekarte', geraet: 'Ihr Standort' }

export interface Wetter {
  /** m/s */
  wind: number
  /** m/s */
  boeen: number
  /** Grad, Richtung, AUS der der Wind kommt */
  richtung: number
  /** °C */
  temperatur: number
  /** mm */
  niederschlag: number
  code: number
  /** Meter; nicht jedes Modell liefert die Sicht */
  sicht?: number
  /** Zeitpunkt der Werte (ms seit 1970) */
  zeit: number
}

/** 2 Nachkommastellen (~1 km); genauere Koordinaten verlassen das Gerät nicht */
export function runden(p: GeoPunkt): GeoPunkt {
  const r = (n: number) => Math.round(n * 100) / 100 || 0 // kein -0
  return { lat: r(p.lat), lng: r(p.lng) }
}

const gueltig = (p: GeoPunkt | undefined): p is GeoPunkt => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180

function mitte(punkte: (GeoPunkt | undefined)[]): GeoPunkt | undefined {
  const g = punkte.filter(gueltig)
  if (!g.length) return undefined
  return { lat: g.reduce((s, p) => s + p.lat, 0) / g.length, lng: g.reduce((s, p) => s + p.lng, 0) / g.length }
}

/** Ort für das Wetter: Lage-Mittelpunkt, sonst Teams, sonst Lageobjekte, sonst (nach Zustimmung) das Gerät. Gerundet. */
export function ortBestimmen(
  mittelpunkt: GeoPunkt | undefined,
  teams: readonly Pick<LageTeam, 'status' | 'position'>[],
  objekte: readonly Pick<LageObjekt, 'geometrie'>[],
  geraet?: GeoPunkt,
): (GeoPunkt & { quelle: OrtQuelle }) | undefined {
  const kandidaten: [OrtQuelle, GeoPunkt | undefined][] = [
    ['lage', gueltig(mittelpunkt) ? mittelpunkt : undefined],
    ['teams', mitte(teams.filter((t) => t.status !== 'abgemeldet').map((t) => t.position))],
    // jedes Objekt zählt einmal, egal wie viele Eckpunkte es hat
    ['objekte', mitte(objekte.map((o) => (o.geometrie.typ === 'punkt' ? o.geometrie : mitte(o.geometrie.punkte))))],
    ['geraet', gueltig(geraet) ? geraet : undefined],
  ]
  for (const [quelle, p] of kandidaten) if (p) return { ...runden(p), quelle }
  return undefined
}

export function wetterUrl(p: GeoPunkt): string {
  const g = runden(p)
  const q = new URLSearchParams({
    latitude: g.lat.toFixed(2),
    longitude: g.lng.toFixed(2),
    current: 'wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,precipitation,weather_code,visibility',
    wind_speed_unit: 'ms',
    timezone: 'auto',
    timeformat: 'unixtime',
    models: 'best_match',
  })
  return `${WETTER_URL}?${q}`
}

/** null = Antwort unbrauchbar */
export function wetterPruefen(antwort: unknown): Wetter | null {
  const c = (antwort as { current?: unknown } | null)?.current
  if (!c || typeof c !== 'object') return null
  const f = c as Record<string, unknown>
  const zahl = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined)
  const wind = zahl(f.wind_speed_10m, 0, 150)
  const boeen = zahl(f.wind_gusts_10m, 0, 200)
  const richtung = zahl(f.wind_direction_10m, 0, 360)
  const temperatur = zahl(f.temperature_2m, -90, 65)
  const niederschlag = zahl(f.precipitation, 0, 1000)
  const code = zahl(f.weather_code, 0, 99)
  const zeit = zahl(f.time, 1_000_000_000, 10_000_000_000)
  if (
    wind === undefined || boeen === undefined || richtung === undefined || temperatur === undefined ||
    niederschlag === undefined || code === undefined || !Number.isInteger(code) || zeit === undefined
  )
    return null
  return { wind, boeen, richtung, temperatur, niederschlag, code, sicht: zahl(f.visibility, 0, 1_000_000), zeit: zeit * 1000 }
}

const RICHTUNGEN = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'] as const

export const himmelsrichtung = (grad: number) => RICHTUNGEN[Math.round((((grad % 360) + 360) % 360) / 45) % 8]!

export const kmh = (ms: number) => Math.round(ms * 3.6)

export type Ampel = 'ok' | 'warn' | 'fehler'

const GEWITTER = new Set([95, 96, 99])

export function ampel(w: Pick<Wetter, 'wind' | 'boeen' | 'code'>): Ampel {
  if (w.boeen >= 15 || GEWITTER.has(w.code)) return 'fehler'
  if (w.wind >= 10 || w.boeen >= 12) return 'warn'
  return 'ok'
}

export type WetterArt = 'klar' | 'wolken' | 'nebel' | 'regen' | 'schnee' | 'gewitter' | 'unbekannt'

/** WMO-Wettercode auf wenige Kategorien */
export function wetterArt(code: number): { art: WetterArt; text: string } {
  if (code === 0) return { art: 'klar', text: 'Klar' }
  if (code <= 2) return { art: 'klar', text: 'Heiter' }
  if (code === 3) return { art: 'wolken', text: 'Bewölkt' }
  if (code === 45 || code === 48) return { art: 'nebel', text: 'Nebel' }
  if (code >= 51 && code <= 57) return { art: 'regen', text: 'Nieselregen' }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { art: 'regen', text: 'Regen' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { art: 'schnee', text: 'Schnee' }
  if (GEWITTER.has(code)) return { art: 'gewitter', text: 'Gewitter' }
  return { art: 'unbekannt', text: 'Unbekannt' }
}
