/**
 * Koordinaten aus Freitext lesen (Dezimalgrad, Grad/Minuten/Sekunden, Kopie aus Google Maps).
 * Reine Funktionen. Reihenfolge ohne Himmelsrichtung: Breite, Länge.
 */
import type { GeoPunkt } from '../../db/types'
import { fmtGrad } from './export'

export type KoordinatenErgebnis = { punkt: GeoPunkt; fehler?: undefined } | { punkt?: undefined; fehler: string }

export const fmtKoordinaten = (p: GeoPunkt): string => `${fmtGrad(p.lat)}, ${fmtGrad(p.lng)}`

const BEISPIEL = 'z. B. „47.87512, 15.89344“ oder „47°52\'30.4"N 15°53\'36.4"E“'
const UNLESBAR = `Koordinaten nicht erkannt – bitte Breite und Länge eingeben, ${BEISPIEL}.`

class Fehlerhaft extends Error {}

/** typografische Zeichen (Handy-Tastaturen, PDF-Kopien) vereinheitlichen */
const normalisieren = (s: string) =>
  s
    .replace(/[\u2018\u2019\u201a\u00b4`\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e\u2033]/g, '"')
    .replace(/''/g, '"')
    .replace(/[\u00ba\u02da]/g, '°')
    .replace(/[\u2212\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\((.*)\)$/, '$1')
    .trim()

const zahl = (s: string) => Number(s.replace(',', '.'))

const WERT = /^([+-])? ?(\d+(?:[.,]\d+)?)(?: ?° ?(?:(\d+(?:[.,]\d+)?) ?' ?(?:(\d+(?:[.,]\d+)?) ?"?)?)?)?$/

/** Ein Wert (ohne Himmelsrichtung) in Dezimalgrad */
function wert(teil: string, mitRichtung: boolean): number {
  const m = WERT.exec(teil.replace(/^[ ,;/]+|[ ,;/]+$/g, ''))
  if (!m) throw new Fehlerhaft(UNLESBAR)
  const [, vorzeichen, grad, min, sek] = m
  if (vorzeichen && mitRichtung) throw new Fehlerhaft('Bitte entweder Vorzeichen oder Himmelsrichtung (N/S/E/W) angeben, nicht beides.')
  if ((min !== undefined && !/^\d+$/.test(grad)) || (sek !== undefined && !/^\d+$/.test(min))) throw new Fehlerhaft(UNLESBAR)
  if (min !== undefined && zahl(min) >= 60) throw new Fehlerhaft('Minuten müssen kleiner als 60 sein.')
  if (sek !== undefined && zahl(sek) >= 60) throw new Fehlerhaft('Sekunden müssen kleiner als 60 sein.')
  const w = zahl(grad) + (min ? zahl(min) / 60 : 0) + (sek ? zahl(sek) / 3600 : 0)
  return vorzeichen === '-' ? -w : w
}

/** zwei Werte ohne Himmelsrichtung trennen; Dezimalkomma und Trennkomma dürfen nicht verwechselt werden */
function trennen(s: string): [string, string] {
  if (s.includes(';')) {
    const t = s.split(';')
    if (t.length === 2) return [t[0], t[1]]
    throw new Fehlerhaft(UNLESBAR)
  }
  const n = '[+-]?\\d+(?:[.,]\\d+)?'
  const m =
    new RegExp(`^(${n})(?: ?, | )(${n})$`).exec(s) ??
    /^([+-]?\d+\.\d+),([+-]?\d+\.\d+)$/.exec(s) ??
    // Grad/Minuten ohne Buchstaben: Komma mit Leerzeichen trennt
    (s.includes('°') ? /^([^,]*°.*?), ([^,]*°.*)$/.exec(s) ?? /^(.*°.*?["']) (.*°.*)$/.exec(s) : null)
  if (!m) throw new Fehlerhaft(UNLESBAR)
  return [m[1], m[2]]
}

function lesen(eingabe: string): GeoPunkt {
  const s = normalisieren(eingabe)
  if (!s) throw new Fehlerhaft('Bitte Koordinaten eingeben.')
  if (s.length > 100) throw new Fehlerhaft('Bitte nur die Koordinaten eines Punkts eingeben.')
  const buchstaben = [...s.matchAll(/\p{L}/gu)].filter((m) => m[0] !== '°' && m[0] !== 'º')
  if (buchstaben.length === 0) {
    const [a, b] = trennen(s)
    return { lat: wert(a.trim(), false), lng: wert(b.trim(), false) }
  }
  if (buchstaben.length !== 2 || buchstaben.some((m) => !/^[nseow]$/i.test(m[0]))) throw new Fehlerhaft(UNLESBAR)
  const [i, j] = [buchstaben[0].index, buchstaben[1].index]
  // Buchstabe vor („N 47.8“) oder nach dem Wert („47.8 N“)
  const vorne = i === 0
  if (!vorne && j !== s.length - 1) throw new Fehlerhaft(UNLESBAR)
  const teile = vorne ? [s.slice(i + 1, j), s.slice(j + 1)] : [s.slice(0, i), s.slice(i + 1, j)]
  const werte: Partial<GeoPunkt> = {}
  teile.forEach((teil, k) => {
    const r = buchstaben[k][0].toUpperCase()
    const achse = r === 'N' || r === 'S' ? 'lat' : 'lng'
    if (werte[achse] !== undefined) throw new Fehlerhaft('Bitte eine Breite (N/S) und eine Länge (E/W) angeben.')
    const w = wert(teil.trim(), true)
    werte[achse] = r === 'S' || r === 'W' ? -w : w
  })
  return werte as GeoPunkt
}

export function koordinatenParsen(eingabe: string): KoordinatenErgebnis {
  try {
    const p = lesen(eingabe)
    if (Math.abs(p.lat) > 90) return { fehler: 'Die Breite muss zwischen −90 und 90 liegen (Reihenfolge: Breite, Länge).' }
    if (Math.abs(p.lng) > 180) return { fehler: 'Die Länge muss zwischen −180 und 180 liegen.' }
    return { punkt: p }
  } catch (e) {
    if (e instanceof Fehlerhaft) return { fehler: e.message }
    throw e
  }
}

/** großzügiger Rahmen um Österreich und seine Nachbarländer */
const inRegion = (p: GeoPunkt) => p.lat >= 35.5 && p.lat <= 55.1 && p.lng >= 5.8 && p.lng <= 22.9

/** Warnung (kein Blocker), wenn der Punkt weit weg liegt; `tausch`, wenn Breite/Länge vertauscht scheinen */
export function regionHinweis(p: GeoPunkt): { text: string; tausch?: GeoPunkt } | undefined {
  if (inRegion(p)) return undefined
  const tausch = { lat: p.lng, lng: p.lat }
  return inRegion(tausch)
    ? { text: 'Der Punkt liegt weit außerhalb Österreichs – Breite und Länge vertauscht?', tausch }
    : { text: 'Der Punkt liegt außerhalb Österreichs und der Nachbarländer. Bitte prüfen.' }
}
