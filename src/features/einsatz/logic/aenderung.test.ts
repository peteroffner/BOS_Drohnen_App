import { describe, expect, it } from 'vitest'
import type { EinsatzAenderung } from '../../../db/types'
import { neuerEinsatz } from './einsatz'
import {
  aenderungenAppendOnly,
  haengeAenderungAn,
  hatFrischenEintrag,
  kommentarFehler,
  kommentarGueltig,
  neueAenderung,
  stelleGeschuetzteFelderWiederHer,
} from './aenderung'

const jetztMs = Date.parse('2026-12-11T12:00:00Z')
const eintrag = (p: Partial<EinsatzAenderung> = {}): EinsatzAenderung => ({
  id: 'a1',
  zeit: '2026-12-11T11:00:00Z',
  autor: 'Admin',
  userId: 'u1',
  kommentar: 'Flugzeit korrigiert (Tippfehler)',
  ...p,
})

describe('Kommentar', () => {
  it('mindestens 10 Zeichen (getrimmt)', () => {
    expect(kommentarGueltig('kurz')).toBe(false)
    expect(kommentarGueltig('   123456789   ')).toBe(false)
    expect(kommentarGueltig('1234567890')).toBe(true)
    expect(kommentarFehler('abc')).toContain('noch 7')
    expect(kommentarFehler('1234567890')).toBeNull()
  })
  it('neueAenderung trimmt, userId optional', () => {
    expect(neueAenderung({ id: 'x', zeit: 'z', autor: ' A ', kommentar: ' text text text ' })).toEqual({ id: 'x', zeit: 'z', autor: 'A', kommentar: 'text text text' })
    expect(neueAenderung({ id: 'x', zeit: 'z', autor: '', userId: 'u', kommentar: 'k' }).autor).toBe('Unbekannt')
  })
})

describe('Protokoll', () => {
  it('append-only', () => {
    const a = [eintrag()]
    expect(aenderungenAppendOnly(a, [...a, eintrag({ id: 'a2' })])).toBe(true)
    expect(aenderungenAppendOnly(undefined, a)).toBe(true)
    expect(aenderungenAppendOnly(a, [])).toBe(false)
    expect(aenderungenAppendOnly(a, [eintrag({ kommentar: 'umgeschrieben!!!' })])).toBe(false)
    expect(aenderungenAppendOnly(a, [eintrag({ id: 'a2' }), a[0]])).toBe(false)
  })
  it('haengeAenderungAn hängt an', () => {
    const e = neuerEinsatz('e1', 'o', '2026-12-01T10:00:00Z')
    haengeAenderungAn(e, eintrag())
    haengeAenderungAn(e, eintrag({ id: 'a2' }))
    expect(e.aenderungen?.map((x) => x.id)).toEqual(['a1', 'a2'])
  })
  it('frischer eigener Eintrag (12 h, Kommentar, userId)', () => {
    expect(hatFrischenEintrag([eintrag()], 'u1', jetztMs)).toBe(true)
    expect(hatFrischenEintrag([eintrag()], 'u2', jetztMs)).toBe(false)
    expect(hatFrischenEintrag([eintrag()], undefined, jetztMs)).toBe(false)
    expect(hatFrischenEintrag([eintrag({ zeit: '2026-12-10T23:00:00Z' })], 'u1', jetztMs)).toBe(false)
    expect(hatFrischenEintrag([eintrag({ zeit: '2026-12-11T00:30:00Z' })], 'u1', jetztMs)).toBe(true)
    expect(hatFrischenEintrag([eintrag({ kommentar: 'kurz' })], 'u1', jetztMs)).toBe(false)
    expect(hatFrischenEintrag([eintrag({ zeit: 'kaputt' })], 'u1', jetztMs)).toBe(false)
    expect(hatFrischenEintrag([eintrag({ zeit: '2026-12-13T00:00:00Z' })], 'u1', jetztMs)).toBe(false)
  })
})

describe('geschützte Felder', () => {
  const abgeschlossen = () => {
    const e = neuerEinsatz('e1', 'o', '2026-12-01T10:00:00Z')
    e.status = 'abgeschlossen'
    e.abgeschlossenAm = '2026-12-01T10:00:00Z'
    e.unterschriften = [{ key: 'pilot', rolle: 'pilot', name: 'P', dataUrl: 'd', zeit: 'z' } as never]
    e.nachtraege = [{ zeit: 'z', autor: 'a', text: 't' }]
    return e
  }
  it('stellt Status, Unterschriften, Nachträge, Protokoll zurück – lässt Inhalt unberührt', () => {
    const vorher = structuredClone(abgeschlossen())
    const e = abgeschlossen()
    e.status = 'laufend'
    e.unterschriften = []
    e.nachtraege = []
    e.aenderungen = [eintrag()]
    e.grund = 'neu'
    const zurueck = stelleGeschuetzteFelderWiederHer(vorher, e)
    expect(zurueck.sort()).toEqual(['aenderungen', 'nachtraege', 'status', 'unterschriften'])
    expect(e.status).toBe('abgeschlossen')
    expect(e.unterschriften).toEqual(vorher.unterschriften)
    expect(e.aenderungen).toBeUndefined()
    expect(e.grund).toBe('neu')
  })
  it('nichts zu tun, wenn unverändert', () => {
    const v = abgeschlossen()
    expect(stelleGeschuetzteFelderWiederHer(structuredClone(v), v)).toEqual([])
  })
})
