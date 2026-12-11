import { describe, expect, it } from 'vitest'
import type { Ausleihe, Einsatz, Geraet, Mangel, Reservierung, Termin } from '../../db/types'
import { bereitschaft, einsatzSchritte, hinweise, kalenderEintraege, kennzahlen, laufendeEinsaetze, punkteJeTag, zeitKurz } from './logik'
import { monatsTage } from '../reservierungen/logik'

const JETZT = new Date(2026, 11, 11, 10, 0) // Fr 11.12.2026 10:00
const lokal = (t: number, h = 0, m = 0, mon = 11) => new Date(2026, mon, t, h, m).toISOString()

const g = (id: string, o: Partial<Geraet> = {}) => ({ id, orgId: 'o', name: id, hersteller: 'DJI', modell: 'M30', status: 'einsatzbereit', akkus: [], erstelltAm: '', ...o }) as Geraet
const einsatz = (id: string, o: Partial<Einsatz> = {}) =>
  ({ id, orgId: 'o', status: 'laufend', art: 'einsatz', datum: lokal(11, 8), geraetIds: [], rollen: {}, fluege: [], ...o }) as unknown as Einsatz
const flug = (nr: number, start: string, landung: string | undefined, geraetId = 'g1') => ({ id: 'f' + nr, nr, pilotId: 'p', geraetId, start, landung, zwischencheck: false })
const termin = (id: string, o: Partial<Termin>): Termin => ({ id, orgId: 'o', titel: id, art: 'uebung', von: lokal(12, 9), bis: lokal(12, 12), erstelltVon: { name: 'x' }, erstelltAm: '', geaendertAm: '', ...o })
const res = (id: string, o: Partial<Reservierung> = {}): Reservierung =>
  ({ id, orgId: 'o', geraetId: 'g1', von: lokal(14, 8), bis: lokal(15, 8), zweck: 'uebung', organisation: 'FF Bergdorf', status: 'genehmigt', beantragtVon: { name: 'x' }, beantragtAm: '', geaendertAm: '', ...o }) as Reservierung

describe('einsatzSchritte', () => {
  const z = (s: Parameters<typeof einsatzSchritte>[0]) => einsatzSchritte(s).map((x) => x.zustand)
  it('folgt dem Einsatz-Status', () => {
    expect(z('vorbereitung')).toEqual(['aktuell', 'offen', 'offen', 'offen'])
    expect(z('laufend')).toEqual(['erledigt', 'aktuell', 'offen', 'offen'])
    expect(z('nachbereitung')).toEqual(['erledigt', 'erledigt', 'aktuell', 'offen'])
    expect(z('abgeschlossen')).toEqual(['erledigt', 'erledigt', 'erledigt', 'erledigt'])
  })
})

describe('laufendeEinsaetze', () => {
  it('ohne abgeschlossene, neueste zuerst', () => {
    const l = laufendeEinsaetze([einsatz('a', { datum: lokal(1) }), einsatz('b', { status: 'abgeschlossen' }), einsatz('c', { status: 'vorbereitung', datum: lokal(5) })])
    expect(l.map((e) => e.id)).toEqual(['c', 'a'])
  })
})

describe('kennzahlen', () => {
  it('berechnet Jahres- und Monatswerte nur aus gelandeten Flügen', () => {
    const e1 = einsatz('a', { art: 'training', fluege: [flug(1, lokal(5, 10), lokal(5, 10, 30)), flug(2, lokal(6, 10), undefined)] as never })
    const e2 = einsatz('b', { datum: lokal(1, 8, 0, 3), fluege: [flug(1, lokal(1, 10, 0, 3), lokal(1, 11, 30, 3))] as never })
    const alt = einsatz('c', { datum: new Date(2025, 5, 1).toISOString() })
    const k = kennzahlen([e1, e2, alt], JETZT)
    expect(k).toMatchObject({ einsaetze: 2, uebungen: 1, fluege: 2, minuten: 120, minutenJeFlug: 60, minutenMonat: 30 })
  })
  it('ohne Flüge keine Division durch 0', () => expect(kennzahlen([], JETZT).minutenJeFlug).toBe(0))
})

describe('bereitschaft', () => {
  const verleih = { id: 'a', geraetId: 'g3', status: 'verliehen', empfaenger: 'FF Talheim', ausgabeZeit: lokal(9) } as Ausleihe
  const mangel = { id: 'm', geraetId: 'g4', beschreibung: 'x' } as Mangel
  const geraete = [g('g1'), g('g2'), g('g3'), g('g4'), g('g5', { status: 'ausser_dienst' }), g('g6', { status: 'wartung' })]
  const laufend = einsatz('e', { fluege: [flug(1, lokal(11, 9), undefined, 'g1')] as never })
  const s = (id: string, e = [laufend], m = [mangel]) => bereitschaft(geraete, e, [verleih], m).find((z) => z.geraet.id === id)!.status
  it('ordnet den Status zu', () => {
    expect(s('g1')).toBe('im_einsatz')
    expect(s('g2')).toBe('bereit')
    expect(s('g3')).toBe('verliehen')
    expect(s('g4')).toBe('eingeschraenkt')
    expect(s('g5')).toBe('nicht_bereit')
    expect(s('g6')).toBe('eingeschraenkt')
  })
  it('Einsatz in Vorbereitung belegt kein Gerät, laufender schon', () => {
    expect(s('g2', [einsatz('v', { status: 'vorbereitung', geraetIds: ['g2'] })])).toBe('bereit')
    expect(s('g2', [einsatz('l', { geraetIds: ['g2'] })])).toBe('im_einsatz')
  })
  it('behobene Mängel zählen nicht', () => expect(s('g4', [], [{ ...mangel, behobenAm: lokal(1) }])).toBe('bereit'))
})

describe('kalenderEintraege', () => {
  const geraete = [g('g1')]
  it('nur die nächsten 14 Tage, sortiert, mit Reservierungsstatus', () => {
    const l = kalenderEintraege(
      [termin('t1', {}), termin('weit', { von: lokal(30, 9), bis: lokal(30, 10) }), termin('vorbei', { von: lokal(1, 9), bis: lokal(1, 10) })],
      [res('r1'), res('r2', { status: 'beantragt', von: lokal(13, 8), bis: lokal(13, 9) }), res('r3', { status: 'abgelehnt' })],
      [],
      geraete,
      JETZT,
    )
    expect(l.map((x) => x.key)).toEqual(['tt1', 'rr2', 'rr1'])
    expect(l[1].badge).toBe('beantragt')
    expect(l[1].zeit).toContain('wartet auf Freigabe')
    expect(l[2].titel).toBe('g1 · FF Bergdorf')
  })
  it('laufende Mehrtagestermine erscheinen heute', () => {
    const l = kalenderEintraege([termin('lang', { von: lokal(9, 0), bis: lokal(13, 0), ganztaegig: true })], [], [], geraete, JETZT)
    expect(l[0].tag).toBe('2026-12-11')
    expect(l[0].zeit).toContain('ganztägig')
  })
  it('zeitKurz', () => {
    expect(zeitKurz(lokal(12, 9), lokal(12, 12))).toBe('09:00 – 12:00')
    expect(zeitKurz(lokal(12, 0), lokal(13, 0), true)).toBe('ganztägig')
  })
})

describe('punkteJeTag', () => {
  it('Punkte an Tagen mit Terminen/Reservierungen, höchstens 3', () => {
    const tage = monatsTage(2026, 11, JETZT)
    const m = punkteJeTag(tage, [termin('a', {}), termin('b', {}), termin('c', {}), termin('d', {})], [res('r')], [])
    expect(m.get('2026-12-12')).toHaveLength(3)
    expect(m.get('2026-12-14')).toEqual([{ art: 'reservierung', key: 'genehmigt' }])
    expect(m.has('2026-12-20')).toBe(false)
  })
})

describe('hinweise', () => {
  const basis = { piloten: [], einsaetze: [], regeln: {} as never, geraete: [g('g1', { name: 'Hornisse 1' })], maengel: [], ausleihen: [], reservierungen: [], darfEntscheiden: true, jetzt: JETZT }
  it('rot vor gelb vor Info', () => {
    const ueberfaellig = { id: 'a', geraetId: 'g1', status: 'verliehen', empfaenger: 'FF Talheim', ausgabeZeit: lokal(1), geplanteRueckgabe: lokal(9) } as Ausleihe
    const l = hinweise({
      ...basis,
      ausleihen: [ueberfaellig],
      maengel: [{ id: 'm', geraetId: 'g1', beschreibung: 'x' } as Mangel],
      reservierungen: [res('r', { status: 'beantragt', von: lokal(20), bis: lokal(21) }), res('h', { von: lokal(11, 14), bis: lokal(12, 8) })],
    })
    expect(l.map((h) => h.stufe)).toEqual(['rot', 'gelb', 'gelb', 'info'])
    expect(l[0].titel).toBe('Rückgabe überfällig')
    expect(l.find((h) => h.key === 'gg1')?.text).toContain('1 offener Mangel')
  })
  it('Anträge nur für Entscheider', () => {
    const r = [res('r', { status: 'beantragt', von: lokal(20), bis: lokal(21) })]
    expect(hinweise({ ...basis, reservierungen: r, darfEntscheiden: false })).toHaveLength(0)
    expect(hinweise({ ...basis, reservierungen: r })).toHaveLength(1)
  })
  it('leer ohne Auffälligkeiten', () => expect(hinweise(basis)).toEqual([]))
})
