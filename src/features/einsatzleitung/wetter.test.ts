import { describe, expect, it } from 'vitest'
import { ampel, himmelsrichtung, kmh, ortBestimmen, runden, wetterArt, wetterPruefen, wetterUrl } from './wetter'

const current = {
  time: 1_800_000_000,
  wind_speed_10m: 4.2,
  wind_gusts_10m: 7,
  wind_direction_10m: 225,
  temperature_2m: -3.5,
  precipitation: 0,
  weather_code: 3,
  visibility: 24140,
}

describe('Ort', () => {
  it('rundet auf 2 Nachkommastellen, auch in der URL', () => {
    expect(runden({ lat: 47.123456, lng: -0.001 })).toEqual({ lat: 47.12, lng: 0 })
    const url = new URL(wetterUrl({ lat: 47.987654, lng: 13.111111 }))
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast')
    expect(url.searchParams.get('latitude')).toBe('47.99')
    expect(url.searchParams.get('longitude')).toBe('13.11')
    expect(url.searchParams.get('wind_speed_unit')).toBe('ms')
    expect(url.search).not.toMatch(/987654|111111/)
  })

  it('Priorität Lage, Teams, Objekte, Gerät', () => {
    const teams = [
      { status: 'bereit' as const, position: { lat: 1, lng: 1, zeit: '' } },
      { status: 'fliegt' as const, position: { lat: 3, lng: 5, zeit: '' } },
      { status: 'abgemeldet' as const, position: { lat: 80, lng: 80, zeit: '' } },
    ]
    const objekte = [
      { geometrie: { typ: 'punkt' as const, lat: 10, lng: 10 } },
      { geometrie: { typ: 'polygon' as const, punkte: [{ lat: 20, lng: 20 }, { lat: 20, lng: 20 }, { lat: 20, lng: 20 }] } },
    ]
    const geraet = { lat: 50, lng: 9 }
    expect(ortBestimmen({ lat: 47, lng: 13 }, teams, objekte, geraet)).toEqual({ lat: 47, lng: 13, quelle: 'lage' })
    expect(ortBestimmen(undefined, teams, objekte, geraet)).toEqual({ lat: 2, lng: 3, quelle: 'teams' })
    expect(ortBestimmen(undefined, [], objekte, geraet)).toEqual({ lat: 15, lng: 15, quelle: 'objekte' })
    expect(ortBestimmen(undefined, [], [], geraet)).toEqual({ lat: 50, lng: 9, quelle: 'geraet' })
    expect(ortBestimmen(undefined, [], [])).toBeUndefined()
  })
})

describe('wetterPruefen', () => {
  it('liest gültige Antworten; Sicht ist optional', () => {
    expect(wetterPruefen({ current })).toMatchObject({ wind: 4.2, boeen: 7, richtung: 225, temperatur: -3.5, sicht: 24140, zeit: 1_800_000_000_000 })
    expect(wetterPruefen({ current: { ...current, visibility: null } })?.sicht).toBeUndefined()
  })

  it.each([
    ['wind_speed_10m', '5'],
    ['wind_speed_10m', -1],
    ['wind_gusts_10m', null],
    ['wind_direction_10m', 361],
    ['temperature_2m', Number.NaN],
    ['precipitation', -0.1],
    ['weather_code', 3.5],
    ['weather_code', 100],
    ['time', '2026-01-01T00:00'],
  ])('verwirft %s = %s', (feld, wert) => {
    expect(wetterPruefen({ current: { ...current, [feld]: wert } })).toBeNull()
  })

  it('verwirft Unsinn', () => {
    for (const x of [null, 1, 'x', {}, { current: 'x' }, { current: [] }]) expect(wetterPruefen(x)).toBeNull()
  })
})

describe('Anzeige', () => {
  it('Himmelsrichtung', () => {
    expect([0, 22, 23, 45, 90, 180, 225, 337, 338, 360].map(himmelsrichtung)).toEqual(['N', 'N', 'NO', 'NO', 'O', 'S', 'SW', 'NW', 'N', 'N'])
    expect(kmh(10)).toBe(36)
  })

  it('Ampel an den Grenzen', () => {
    expect(ampel({ wind: 9.9, boeen: 11.9, code: 0 })).toBe('ok')
    expect(ampel({ wind: 10, boeen: 0, code: 0 })).toBe('warn')
    expect(ampel({ wind: 0, boeen: 12, code: 0 })).toBe('warn')
    expect(ampel({ wind: 0, boeen: 14.9, code: 0 })).toBe('warn')
    expect(ampel({ wind: 0, boeen: 15, code: 0 })).toBe('fehler')
    for (const code of [95, 96, 99]) expect(ampel({ wind: 0, boeen: 0, code })).toBe('fehler')
  })

  it('weather_code zu Text', () => {
    expect([0, 2, 3, 45, 53, 63, 81, 75, 86, 95, 42].map((c) => wetterArt(c).text)).toEqual([
      'Klar', 'Heiter', 'Bewölkt', 'Nebel', 'Nieselregen', 'Regen', 'Regen', 'Schnee', 'Schnee', 'Gewitter', 'Unbekannt',
    ])
  })
})
