import { afterEach, describe, expect, it } from 'vitest'
import {
  autoBreite,
  ladeEinstellung,
  leseEinstellung,
  mitBreite,
  mitSichtbarkeit,
  ohneBreite,
  speichereEinstellung,
  SPALTEN,
  SPALTEN_IDS,
  SPEICHER_SCHLUESSEL,
  STANDARD,
} from './spalten'

afterEach(() => localStorage.clear())

describe('Flugbuch-Spalten', () => {
  it('Definitionen und ID-Liste passen zusammen', () => {
    expect(SPALTEN.map((s) => s.id)).toEqual([...SPALTEN_IDS])
  })

  it('ignoriert kaputte Daten', () => {
    for (const roh of [null, '', '{', 'null', '5', '"x"', '[]']) expect(leseEinstellung(roh)).toEqual(STANDARD)
  })

  it('übernimmt nur bekannte Spalten und sinnvolle Zahlen', () => {
    const roh = JSON.stringify({
      breiten: { pilot: 200.4, datum: 10, geraet: 5000, start: '90', dauer: null, boese: 100, __proto__: 1 },
      ausgeblendet: ['payload', 'payload', 'nr', 'gibtsnicht', 7],
    })
    expect(leseEinstellung(roh)).toEqual({ breiten: { pilot: 200 }, ausgeblendet: ['payload'] })
  })

  it('speichert, lädt und setzt zurück', () => {
    let e = mitBreite(STANDARD, 'pilot', 20)
    expect(e.breiten.pilot).toBe(60)
    e = mitSichtbarkeit(e, 'unfall', false)
    speichereEinstellung(e)
    expect(ladeEinstellung()).toEqual(e)
    expect(ohneBreite(e, 'pilot').breiten).toEqual({})
    expect(mitSichtbarkeit(e, 'unfall', true).ausgeblendet).toEqual([])
    expect(mitSichtbarkeit(e, 'nr', false)).toBe(e)
    speichereEinstellung(STANDARD)
    expect(localStorage.getItem(SPEICHER_SCHLUESSEL)).toBeNull()
  })

  it('automatische Breite bleibt in den Grenzen der Spalte', () => {
    const pilot = SPALTEN.find((s) => s.id === 'pilot')!
    expect(autoBreite(pilot, [])).toBe(pilot.min)
    expect(autoBreite(pilot, ['x'.repeat(20)])).toBe(180)
    expect(autoBreite(pilot, ['x'.repeat(500)])).toBe(pilot.max)
  })
})
