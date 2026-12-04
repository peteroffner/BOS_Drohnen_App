import { describe, expect, it } from 'vitest'
import type { Einsatz, Geraet, Mangel, Pilot } from '../../../db/types'
import { loeschFolgen } from './loeschen'

const g = { id: 'g1', name: 'Hornisse 1', akkus: [{ id: 'a1', nummer: '1', art: 'drohne', status: 'ok' }] } as unknown as Geraet
const p = { id: 'p1', vorname: 'Max', nachname: 'Muster' } as unknown as Pilot
const e = {
  id: 'e1',
  fluege: [
    { id: 'f1', nr: 1, pilotId: 'p1', geraetId: 'g1', akkuId: 'a1', start: '2026-01-01T10:00:00Z', landung: '2026-01-01T10:20:00Z', zwischencheck: true },
    { id: 'f2', nr: 2, pilotId: 'p1', geraetId: 'g1', akkuId: 'a1', start: '2026-01-01T11:00:00Z', landung: '2026-01-01T11:10:00Z', zwischencheck: true },
    { id: 'f3', nr: 3, pilotId: 'p1', geraetId: 'g1', start: '2026-01-01T12:00:00Z', zwischencheck: true },
  ],
} as unknown as Einsatz

describe('Folgen des Löschens', () => {
  it('summiert gelandete Flüge je Gerät, Pilot und Akku', () => {
    const f = loeschFolgen(e, [g], [p], [{ id: 'm', einsatzId: 'e1' } as Mangel, { id: 'x', einsatzId: 'e2' } as Mangel])
    expect(f.fluege).toBe(2)
    expect(f.minuten).toBe(30)
    expect(f.geraete).toEqual([{ name: 'Hornisse 1', fluege: 2, minuten: 30 }])
    expect(f.piloten[0]).toMatchObject({ name: 'Max Muster', fluege: 2 })
    expect(f.akkus).toEqual([{ name: 'Hornisse 1 · Akku Nr. 1', zyklen: 2 }])
    expect(f.maengel).toBe(1)
  })
})
