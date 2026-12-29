import { describe, expect, it } from 'vitest'
import { fmtDms, kopierText } from './export'
import { fmtKoordinaten, koordinatenParsen, regionHinweis } from './koordinaten'

const P = { lat: 47.87512, lng: 15.89344 }
const DMS = { lat: 47 + 52 / 60 + 30.4 / 3600, lng: 15 + 53 / 60 + 36.4 / 3600 }

function erwarte(eingabe: string, soll: { lat: number; lng: number }) {
  const r = koordinatenParsen(eingabe)
  expect(r.fehler, eingabe).toBeUndefined()
  expect(r.punkt!.lat, eingabe).toBeCloseTo(soll.lat, 6)
  expect(r.punkt!.lng, eingabe).toBeCloseTo(soll.lng, 6)
}

describe('koordinatenParsen', () => {
  it.each([
    '47.87512, 15.89344',
    '47.87512,15.89344',
    '47.87512 15.89344',
    '47,87512 15,89344',
    '47,87512, 15,89344',
    '47.87512;15.89344',
    '47,87512; 15,89344',
    '  (47.87512, 15.89344) ',
    '47.87512\n15.89344',
    '47.87512°, 15.89344°',
    'N 47.87512 E 15.89344',
    'n47.87512, e15.89344',
    '47.87512N 15.89344E',
    '47.87512° N, 15.89344° O',
    'N 47,87512 O 15,89344',
    'E 15.89344 N 47.87512',
    '15.89344E 47.87512N',
  ])('Dezimalgrad: %s', (s) => erwarte(s, P))

  it.each([
    `47°52'30.4"N 15°53'36.4"E`,
    '47°52′30.4″N 15°53′36.4″E',
    '47° 52\u2019 30,4\u201d N, 15° 53\u2019 36,4\u201d O',
    `47°52'30.4''N 15°53'36.4''E`,
    `N 47° 52' 30.4" E 015° 53' 36.4"`,
    `47°52'30.4", 15°53'36.4"`,
  ])('Grad/Minuten/Sekunden: %s', (s) => erwarte(s, DMS))

  it('Grad und Dezimalminuten', () => {
    const soll = { lat: 47 + 52.507 / 60, lng: 15 + 53.606 / 60 }
    erwarte("47°52.507' N 15°53.606' E", soll)
    erwarte("N 47° 52,507' E 15° 53,606'", soll)
  })
  it('Süd, West und Vorzeichen', () => {
    erwarte('33.5 S 70.25 W', { lat: -33.5, lng: -70.25 })
    erwarte('-33.5, -70.25', { lat: -33.5, lng: -70.25 })
    erwarte('\u221233.5; 151', { lat: -33.5, lng: 151 })
  })
  it('liest die eigenen Ausgaben wieder ein', () => {
    for (const p of [P, { lat: -33.99999, lng: -0.5 }]) {
      erwarte(kopierText([p]), p)
      const r = koordinatenParsen(fmtDms(p)).punkt!
      expect(r.lat).toBeCloseTo(p.lat, 4)
      expect(r.lng).toBeCloseTo(p.lng, 4)
    }
    expect(fmtKoordinaten(P)).toBe('47.87512, 15.89344')
  })

  it.each([
    '',
    '47.87512',
    '47,15',
    '47,87512,15,89344',
    '47.1, 15.2, 16.3',
    '47.1 15.2\n47.3 15.4',
    'Hochfeld',
    'N 47.8 15.8',
    '47.8 N 15.8 N',
    'N 47.8 E 15.8 W',
    '-47.8 N 15.8 E',
    '47°75\'N 15°E',
    '47°12\'60"N 15°E',
    '47.5°12\'N 15°E',
    '91, 15',
    '47, 181',
    'x'.repeat(5000),
    '1'.repeat(99) + ' ',
  ])('lehnt ab: %s', (s) => {
    const r = koordinatenParsen(s)
    expect(r.punkt).toBeUndefined()
    expect(r.fehler).toBeTruthy()
  })
})

describe('regionHinweis', () => {
  it('nichts in Österreich und Nachbarländern', () => {
    expect(regionHinweis(P)).toBeUndefined()
    expect(regionHinweis({ lat: 52.5, lng: 13.4 })).toBeUndefined()
  })
  it('bietet bei Verwechslung den Tausch an', () => {
    expect(regionHinweis({ lat: P.lng, lng: P.lat })?.tausch).toEqual(P)
  })
  it('warnt sonst nur', () => {
    const h = regionHinweis({ lat: -33.5, lng: 151 })
    expect(h?.text).toContain('außerhalb')
    expect(h?.tausch).toBeUndefined()
  })
})
