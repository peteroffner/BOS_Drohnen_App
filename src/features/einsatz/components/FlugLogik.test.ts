import { describe, expect, it } from 'vitest'
import type { Einsatz, Pilot } from '../../../db/types'
import { fromLocalInput } from '../../../lib/format'
import { pruefeWechsel, sortierteWechsel, uebernehmePilot, vorschlagWechsel, wechselZeitIso, type WechselEintrag } from './FlugLogik'

const S = fromLocalInput('2026-03-01T23:40')!
const L = fromLocalInput('2026-03-02T00:20')!
const w = (eingabe: string, pilotId: string, original?: string): WechselEintrag => ({ schluessel: eingabe + pilotId, eingabe, pilotId, original })

describe('wechselZeitIso', () => {
  it('behält Sekunden bei unveränderter Eingabe, sonst neue Zeit', () => {
    const orig = new Date(2026, 2, 1, 23, 50, 37).toISOString()
    expect(wechselZeitIso({ original: orig, eingabe: '2026-03-01T23:50' })).toBe(orig)
    expect(wechselZeitIso({ original: orig, eingabe: '2026-03-01T23:55' })).toBe(fromLocalInput('2026-03-01T23:55'))
    expect(wechselZeitIso({ eingabe: '' })).toBeUndefined()
  })
})

describe('pruefeWechsel', () => {
  it('gültig über Mitternacht', () => {
    expect(pruefeWechsel(S, L, 'a', [w('2026-03-02T00:05', 'b')])).toEqual([undefined])
  })
  it('vor Start, nach Landung, doppelt, ohne Pilot, gleicher Pilot', () => {
    const f = pruefeWechsel(S, L, 'a', [w('2026-03-01T23:00', 'b'), w('2026-03-02T01:00', 'b'), w('2026-03-02T00:05', 'b'), w('2026-03-02T00:05', 'a'), w('2026-03-02T00:10', '')])
    expect(f[0]).toMatch(/vor dem Start/)
    expect(f[1]).toMatch(/nach der Landung/)
    expect(f[2]).toBeUndefined()
    expect(f[3]).toMatch(/dieselbe Uhrzeit/)
    expect(f[4]).toMatch(/Piloten wählen/)
  })
  it('Wechsel auf denselben Piloten wie davor, auch in Folge', () => {
    expect(pruefeWechsel(S, L, 'a', [w('2026-03-02T00:05', 'a')])[0]).toMatch(/anderen Piloten/)
    expect(pruefeWechsel(S, L, 'a', [w('2026-03-02T00:05', 'b'), w('2026-03-02T00:10', 'b')])[1]).toMatch(/anderen Piloten/)
  })
  it('ohne Landung nur >= Start', () => {
    expect(pruefeWechsel(S, undefined, 'a', [w('2026-03-05T00:00', 'b')])).toEqual([undefined])
  })
  it('unsortierte Eingabe wird in zeitlicher Reihenfolge geprüft', () => {
    expect(pruefeWechsel(S, L, 'a', [w('2026-03-02T00:10', 'a'), w('2026-03-02T00:05', 'b')])).toEqual([undefined, undefined])
  })
})

describe('vorschlagWechsel', () => {
  it('Mitte zwischen Start und Landung, nächster Pilot ≠ vorheriger', () => {
    const v = vorschlagWechsel(S, L, 'a', [], ['a', 'b', 'c'])
    expect(v.zeit).toBe(fromLocalInput('2026-03-02T00:00'))
    expect(v.pilotId).toBe('b')
  })
  it('nach letztem Wechsel; ohne Landung mit „jetzt“', () => {
    const v = vorschlagWechsel(S, undefined, 'a', [w('2026-03-02T00:00', 'b')], ['a', 'b'], new Date('2026-03-02T00:40:00').getTime())
    expect(v.zeit).toBe(fromLocalInput('2026-03-02T00:20'))
    expect(v.pilotId).toBe('a')
  })
  it('kein anderer Pilot -> leer', () => {
    expect(vorschlagWechsel(S, L, 'a', [], ['a']).pilotId).toBe('')
  })
})

describe('sortierteWechsel / uebernehmePilot', () => {
  it('sortiert', () => {
    expect(sortierteWechsel([w('2026-03-02T00:10', 'c'), w('2026-03-02T00:05', 'b')]).map((x) => x.pilotId)).toEqual(['b', 'c'])
  })
  it('übernimmt unbekannte Piloten als weitere Piloten', () => {
    const e = { rollen: { pilot: { pilotId: 'a', name: 'A' } } } as unknown as Einsatz
    const p = { id: 'b', vorname: 'B', nachname: 'X' } as Pilot
    uebernehmePilot(e, [p], 'b')
    uebernehmePilot(e, [p], 'b')
    expect(e.rollen.weiterePiloten).toEqual([{ pilotId: 'b', name: 'B X' }])
  })
})
