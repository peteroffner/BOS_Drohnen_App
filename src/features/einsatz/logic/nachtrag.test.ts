import { describe, expect, it } from 'vitest'
import { einsatzEndeMs, pruefeNachtrag } from './nachtrag'
import { naechsteFlugNr, nachStart, vorschlagPilotId } from './einsatz'
import type { Flug } from '../../../db/types'

const lokal = (s: string) => new Date(s).toISOString()
const einsatz = { datum: lokal('2026-11-22T09:00'), einsatzende: { baz: lokal('2026-11-22T12:00') }, abgeschlossenAm: lokal('2026-11-23T08:00') }
const jetzt = new Date('2026-12-01T12:00').getTime()
const p = (start: string, landung: string, datum = '2026-11-22') => pruefeNachtrag(einsatz, datum, start, landung, jetzt)

describe('pruefeNachtrag', () => {
  it('gültiger Flug ohne Warnung', () => {
    const r = p('09:30', '09:55')
    expect(r).toMatchObject({ startIso: lokal('2026-11-22T09:30'), landIso: lokal('2026-11-22T09:55'), minuten: 25, warnungen: [] })
    expect(r.fehler).toBeUndefined()
  })
  it('Pflichtfelder', () => {
    expect(p('09:30', '09:55', '').fehler).toBe('Datum fehlt')
    expect(p('', '09:55').fehler).toBe('Startzeit fehlt')
    expect(p('09:30', '').fehler).toBe('Landezeit fehlt')
  })
  it('Landung nach Start', () => {
    expect(p('09:30', '09:30').fehler).toContain('nach dem Start')
    expect(p('10:30', '10:00').fehler).toContain('nach dem Start')
  })
  it('höchstens 4 h, Warnung über 1 h', () => {
    expect(p('07:00', '11:00').fehler).toBeUndefined()
    expect(p('07:00', '11:01').fehler).toContain('4 Stunden')
    expect(p('09:00', '10:00').warnungen).toEqual([])
    expect(p('09:00', '10:01').warnungen.join()).toContain('lange Flugdauer')
  })
  it('Flug über Mitternacht', () => {
    const r = p('23:50', '00:10')
    expect(r.fehler).toBeUndefined()
    expect(r.minuten).toBe(20)
    expect(r.landIso).toBe(lokal('2026-11-23T00:10'))
    expect(r.warnungen.join()).toContain('Folgetag')
  })
  it('außerhalb des Einsatzzeitraums nur Warnung', () => {
    for (const r of [p('08:00', '08:20'), p('11:50', '12:10')]) {
      expect(r.fehler).toBeUndefined()
      expect(r.warnungen.join()).toContain('Außerhalb')
    }
  })
  it('keine Zukunft', () => {
    expect(p('11:50', '12:10', '2026-12-01').fehler).toContain('Zukunft')
  })
  it('Einsatzende: Meldungen, sonst Abschluss, sonst jetzt', () => {
    expect(einsatzEndeMs(einsatz, jetzt)).toBe(Date.parse(einsatz.einsatzende.baz))
    expect(einsatzEndeMs({ ...einsatz, einsatzende: {} }, jetzt)).toBe(Date.parse(einsatz.abgeschlossenAm))
    expect(einsatzEndeMs({ datum: einsatz.datum, einsatzende: {} }, jetzt)).toBe(jetzt)
  })
})

describe('Nummer und Reihenfolge nach Nachtrag', () => {
  const flug = (nr: number, start: string, pilotId: string): Flug => ({ id: `f${nr}`, nr, pilotId, geraetId: 'g', start: lokal(start), zwischencheck: false })
  const fluege = [flug(1, '2026-11-22T10:00', 'a'), flug(2, '2026-11-22T11:00', 'b'), flug(3, '2026-11-22T09:00', 'c')]
  it('nächste freie Nummer, keine Umnummerierung', () => {
    expect(naechsteFlugNr({ fluege })).toBe(4)
  })
  it('Anzeige nach Startzeit', () => {
    expect([...fluege].sort(nachStart).map((f) => f.nr)).toEqual([3, 1, 2])
  })
  it('Vorschlag kommt vom zeitlich letzten Flug', () => {
    expect(vorschlagPilotId({ rollen: {}, fluege })).toBe('b')
  })
})
