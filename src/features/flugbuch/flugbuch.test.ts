import { describe, expect, it } from 'vitest'
import type { Einsatz, Geraet, Pilot } from '../../db/types'
import { neuerEinsatz } from '../einsatz/logic/einsatz'
import { filtereFlugbuch, flugbuchSumme, flugbuchZeilen } from './flugbuch'

const pilot: Pilot = {
  id: 'p1',
  orgId: 'o',
  vorname: 'Anna',
  nachname: 'Berger',
  dienstgrad: 'OBM',
  qualifikationen: [],
  freigabe: { erteilt: true },
  aktiv: true,
  erstelltAm: '2026-01-01',
}
const geraet: Geraet = { id: 'g1', orgId: 'o', name: 'Hornisse 1', hersteller: 'DJI', modell: 'M30T', status: 'einsatzbereit', akkus: [], erstelltAm: '2026-01-01' }

const einsatz = (id: string, datum: string, extra: Partial<Einsatz> = {}): Einsatz => ({
  ...neuerEinsatz(id, 'o', datum),
  fluggebiet: 'Au',
  gemeinde: 'Tulln',
  grund: 'Personensuche',
  rollen: { gesamtEinsatzleiter: { name: 'HBI Huber' }, teamleiter: { name: 'BM Maier' } },
  fluege: [
    { id: `${id}f1`, nr: 1, pilotId: 'p1', geraetId: 'g1', start: datum, landung: new Date(new Date(datum).getTime() + 20 * 60000).toISOString(), zwischencheck: false },
  ],
  ...extra,
})

describe('Flugbuch', () => {
  const es = [einsatz('a', '2026-03-01T10:00:00Z'), einsatz('b', '2026-06-01T10:00:00Z', { art: 'training', beschreibung: 'Übung Wärmebild' })]
  const z = flugbuchZeilen(es, [pilot], [geraet])

  it('baut Zeilen laut Flugbuch v2', () => {
    expect(z).toHaveLength(2)
    expect(z[0]).toMatchObject({ lfdNr: 2, pilot: 'OBM Anna Berger', geraet: 'Hornisse 1', einsatzort: 'Au, Tulln', beschreibung: 'Übung Wärmebild', einsatzleiter: 'HBI Huber / BM Maier', minuten: 20 })
    expect(z[1].beschreibung).toBe('Personensuche')
    expect(z[1].lfdNr).toBe(1)
  })

  it('filtert und summiert', () => {
    expect(filtereFlugbuch(z, { von: '2026-04-01' })).toHaveLength(1)
    expect(filtereFlugbuch(z, { bis: '2026-03-01' })).toHaveLength(1)
    expect(filtereFlugbuch(z, { art: 'training' })[0].einsatz.id).toBe('b')
    expect(filtereFlugbuch(z, { pilotId: 'x' })).toHaveLength(0)
    expect(filtereFlugbuch(z, { suche: 'wärme' })).toHaveLength(1)
    expect(flugbuchSumme(z)).toEqual({ fluege: 2, minuten: 40 })
  })
})

describe('Flugbuch – Startpunkt und Pilotwechsel', () => {
  const p2: Pilot = { ...pilot, id: 'p2', vorname: 'Bernd', nachname: 'Klein', dienstgrad: undefined }
  const e = einsatz('w', '2026-07-01T10:00:00Z')
  e.fluege[0].startpunkt = { bezeichnung: 'Einsatzabschnitt 1', position: { lat: 47.1, lng: 13.2 } }
  e.fluege[0].pilotWechsel = [{ zeit: '2026-07-01T10:08:00Z', pilotId: 'p2' }]
  const z = flugbuchZeilen([e], [pilot, p2], [geraet])

  it('Pilotspalte „A → B“, Wechsel-Text, Startpunkt', () => {
    expect(z[0].pilot).toBe('OBM Anna Berger → Bernd Klein')
    expect(z[0].pilotIds).toEqual(['p1', 'p2'])
    expect(z[0].pilotwechsel).toMatch(/OBM Anna Berger \(8 min\) → .*Bernd Klein \(12 min\)/)
    expect(z[0].startpunkt).toBe('Einsatzabschnitt 1 · 47.10000, 13.20000')
    expect(z[0].minuten).toBe(20)
  })

  it('Pilotfilter findet jeden beteiligten Piloten; Suche im Startpunkt', () => {
    expect(filtereFlugbuch(z, { pilotId: 'p2' })).toHaveLength(1)
    expect(filtereFlugbuch(z, { pilotId: 'p1' })).toHaveLength(1)
    expect(filtereFlugbuch(z, { pilotId: 'px' })).toHaveLength(0)
    expect(filtereFlugbuch(z, { suche: 'abschnitt 1' })).toHaveLength(1)
  })

  it('ohne Pilotwechsel unverändert', () => {
    const [n] = flugbuchZeilen([einsatz('n', '2026-07-02T10:00:00Z')], [pilot], [geraet])
    expect(n.pilot).toBe('OBM Anna Berger')
    expect(n.pilotwechsel).toBe('')
    expect(n.startpunkt).toBe('')
  })
})

