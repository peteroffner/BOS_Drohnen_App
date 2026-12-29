/**
 * Koordinaten eines Gebiets/Punkts für die Übertragung auf die Drohne: Anzeige, Zwischenablage
 * und KML 2.2 (Import in DJI Pilot 2). Reine Funktionen.
 */
import type { GeoPunkt, LageGeometrie } from '../../db/types'

export const punkteVon = (g: LageGeometrie): GeoPunkt[] => (g.typ === 'punkt' ? [{ lat: g.lat, lng: g.lng }] : g.punkte)

/** Dezimalgrad, 5 Nachkommastellen (~1 m), Punkt als Dezimaltrenner */
export const fmtGrad = (wert: number): string => wert.toFixed(5)

/** 47.875111 -> 47°52'30.4"N */
function dms(wert: number, positiv: string, negativ: string): string {
  // erst auf Zehntelsekunden runden, damit nie 60.0" oder 60' entsteht
  const zehntel = Math.round(Math.abs(wert) * 36000)
  const grad = Math.floor(zehntel / 36000)
  const min = Math.floor((zehntel % 36000) / 600)
  const sek = (zehntel % 600) / 10
  const richtung = wert < 0 && zehntel > 0 ? negativ : positiv
  return `${grad}°${String(min).padStart(2, '0')}'${sek.toFixed(1).padStart(4, '0')}"${richtung}`
}

export const fmtDms = (p: GeoPunkt): string => `${dms(p.lat, 'N', 'S')} ${dms(p.lng, 'E', 'W')}`

/** Eine Zeile je Punkt „lat, lng“ */
export const kopierText = (punkte: readonly GeoPunkt[]): string => punkte.map((p) => `${fmtGrad(p.lat)}, ${fmtGrad(p.lng)}`).join('\n')

/** XML-Sonderzeichen ersetzen und in XML unzulässige Steuerzeichen entfernen */
export function xmlEscape(text: string): string {
  return Array.from(text)
    .filter((z) => {
      const c = z.codePointAt(0)!
      return c === 9 || c === 10 || c === 13 || (c >= 0x20 && !(c >= 0xd800 && c <= 0xdfff) && c !== 0xfffe && c !== 0xffff)
    })
    .join('')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

const koordinate = (p: GeoPunkt) => `${p.lng.toFixed(7)},${p.lat.toFixed(7)},0`

/** KML 2.2 mit einem Placemark; Polygone als geschlossener Ring, Reihenfolge lng,lat,0 */
export function kmlErzeugen(name: string, geometrie: LageGeometrie): string {
  const n = xmlEscape(name)
  let form: string
  if (geometrie.typ === 'punkt') {
    form = `<Point><coordinates>${koordinate(geometrie)}</coordinates></Point>`
  } else {
    const ring = [...geometrie.punkte]
    const [a, z] = [ring[0], ring[ring.length - 1]]
    if (a && (a.lat !== z.lat || a.lng !== z.lng)) ring.push(a)
    form = `<Polygon><outerBoundaryIs><LinearRing><coordinates>${ring.map(koordinate).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon>`
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2">',
    '  <Document>',
    `    <name>${n}</name>`,
    '    <Placemark>',
    `      <name>${n}</name>`,
    `      ${form}`,
    '    </Placemark>',
    '  </Document>',
    '</kml>',
    '',
  ].join('\n')
}

/** Dateiname aus dem Gebietsnamen: nur Buchstaben, Ziffern, - und _ (Umlaute umgeschrieben) */
export function kmlDateiname(name: string): string {
  const umlaute: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' }
  const basis = name
    .replace(/[äöüÄÖÜß]/g, (z) => umlaute[z])
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 60)
    .replace(/^[_-]+|[_-]+$/g, '')
  return `${basis || 'Gebiet'}.kml`
}
