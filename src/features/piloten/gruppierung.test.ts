import { describe, expect, it } from 'vitest'
import type { Pilot, Qualifikation } from '../../db/types'
import type { Ampel } from '../../lib/stats'
import { gruppiere, leseGruppierung, verfuegbareGruppierungen } from './gruppierung'
import type { PilotZeile } from './logic'

const heute = new Date('2026-06-01')

const zeile = (id: string, p: Partial<Pilot> = {}, ampel: Ampel = 'gruen'): PilotZeile =>
  ({
    pilot: { id, orgId: 'o', vorname: id, nachname: id, qualifikationen: [], freigabe: { erteilt: true }, aktiv: true, erstelltAm: '', ...p },
    status: { ampel, gruende: [] },
  }) as unknown as PilotZeile

const q = (typ: Qualifikation['typ'], gueltigBis?: string): Qualifikation => ({ id: typ + gueltigBis, typ, gueltigBis })

const kurz = (g: ReturnType<typeof gruppiere>) => g.map((x) => [x.name, x.zeilen.map((z) => z.pilot.id).join()])

describe('verfuegbareGruppierungen', () => {
  it('bietet nur Gruppierungen mit Daten an', () => {
    expect(verfuegbareGruppierungen([])).toEqual(['keine'])
    expect(verfuegbareGruppierungen([zeile('a', { dienstgrad: ' ' })])).toEqual(['keine', 'ampel'])
    expect(verfuegbareGruppierungen([zeile('a', { dienstgrad: 'OBI', feuerwehr: 'FF B', qualifikationen: [q('A2')], aktiv: false })])).toEqual([
      'keine', 'feuerwehr', 'dienstgrad', 'ampel', 'qualifikation', 'aktiv',
    ])
  })
})

describe('gruppiere', () => {
  it('Feuerwehr: leer zählt zur eigenen Organisation, Schreibweise egal', () => {
    const z = [zeile('a', { feuerwehr: 'FF Zell' }), zeile('b'), zeile('c', { feuerwehr: ' ff zell ' }), zeile('d', { feuerwehr: 'FF Au' })]
    expect(kurz(gruppiere(z, 'feuerwehr', 'FF Musterdorf'))).toEqual([['FF Au', 'd'], ['FF Musterdorf', 'b'], ['FF Zell', 'a,c']])
  })

  it('Dienstgrad alphabetisch, ohne Angabe zuletzt', () => {
    const z = [zeile('a'), zeile('b', { dienstgrad: 'OBI' }), zeile('c', { dienstgrad: 'FM' })]
    expect(kurz(gruppiere(z, 'dienstgrad', 'x'))).toEqual([['FM', 'c'], ['OBI', 'b'], ['ohne Angabe', 'a']])
  })

  it('Ampel: rot zuerst, Reihenfolge innerhalb bleibt', () => {
    const z = [zeile('a'), zeile('b', {}, 'gelb'), zeile('c', {}, 'rot'), zeile('d')]
    expect(kurz(gruppiere(z, 'ampel', 'x'))).toEqual([['nicht freigegeben', 'c'], ['eingeschränkt', 'b'], ['einsatzbereit', 'a,d']])
  })

  it('Qualifikation: in jeder passenden Gruppe, je Typ einmal, abgelaufene getrennt', () => {
    const z = [
      zeile('a', { qualifikationen: [q('A2'), q('A1_A3'), q('A2', '2020-01-01')] }),
      zeile('b', { qualifikationen: [q('A2', '2020-01-01')] }),
      zeile('c'),
    ]
    expect(kurz(gruppiere(z, 'qualifikation', 'x', heute))).toEqual([
      ['EU-Kompetenznachweis A1/A3', 'a'],
      ['EU-Fernpilotenzeugnis A2', 'a'],
      ['EU-Fernpilotenzeugnis A2 – abgelaufen', 'b'],
      ['ohne Angabe', 'c'],
    ])
  })

  it('aktiv vor inaktiv', () => {
    expect(kurz(gruppiere([zeile('a', { aktiv: false }), zeile('b')], 'aktiv', 'x'))).toEqual([['aktiv', 'b'], ['inaktiv', 'a']])
  })
})

describe('leseGruppierung', () => {
  it('unbekannter Wert → keine Gruppierung', () => {
    expect(leseGruppierung('ampel')).toBe('ampel')
    expect(leseGruppierung('rolle')).toBe('keine')
    expect(leseGruppierung(null)).toBe('keine')
  })
})
