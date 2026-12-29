import { describe, expect, it } from 'vitest'
import { fmtDms, kmlDateiname, kmlErzeugen, kopierText, punkteVon, xmlEscape } from './export'

const dreieck = {
  typ: 'polygon' as const,
  punkte: [
    { lat: 47.8751, lng: 15.8934 },
    { lat: 47.876, lng: 15.9 },
    { lat: 47.87, lng: 15.897 },
  ],
}

describe('Koordinatenformate', () => {
  it('Grad/Minuten/Sekunden', () => {
    expect(fmtDms({ lat: 47 + 52 / 60 + 30.4 / 3600, lng: 15 + 53 / 60 + 36.4 / 3600 })).toBe(`47°52'30.4"N 15°53'36.4"E`)
  })
  it('rundet ohne 60" und kennt Süd/West', () => {
    expect(fmtDms({ lat: -33.999999999, lng: -0.999999999 })).toBe(`34°00'00.0"S 1°00'00.0"W`)
    expect(fmtDms({ lat: -0.0000001, lng: 0 })).toBe(`0°00'00.0"N 0°00'00.0"E`)
  })
  it('Kopiertext: eine Zeile je Punkt', () => {
    expect(kopierText(punkteVon(dreieck))).toBe('47.87510, 15.89340\n47.87600, 15.90000\n47.87000, 15.89700')
    expect(kopierText(punkteVon({ typ: 'punkt', lat: 1, lng: 2 }))).toBe('1.00000, 2.00000')
  })
})

describe('KML', () => {
  it('schließt den Ring und schreibt lng,lat,0', () => {
    const kml = kmlErzeugen('Suchgebiet A', dreieck)
    expect(kml).toContain('<kml xmlns="http://www.opengis.net/kml/2.2">')
    const ring = /<coordinates>(.*)<\/coordinates>/.exec(kml)![1].split(' ')
    expect(ring).toHaveLength(4)
    expect(ring[0]).toBe('15.8934000,47.8751000,0')
    expect(ring[3]).toBe(ring[0])
  })
  it('Punkt', () => {
    expect(kmlErzeugen('P', { typ: 'punkt', lat: 47, lng: 15 })).toContain('<Point><coordinates>15.0000000,47.0000000,0</coordinates></Point>')
  })
  it('maskiert den Namen', () => {
    const kml = kmlErzeugen(`</name><x a="1">&'`, dreieck)
    expect(kml).toContain('<name>&lt;/name&gt;&lt;x a=&quot;1&quot;&gt;&amp;&apos;</name>')
    expect(kml).not.toContain('<x a=')
    expect(xmlEscape('a\u0000b\u0008c\ud800d')).toBe('abcd')
  })
  it('bereinigt den Dateinamen', () => {
    expect(kmlDateiname('Suchgebiet Ö 1 / Süd')).toBe('Suchgebiet_Oe_1_Sued.kml')
    expect(kmlDateiname('../../etc/passwd')).toBe('etc_passwd.kml')
    expect(kmlDateiname('<<>>')).toBe('Gebiet.kml')
  })
})
