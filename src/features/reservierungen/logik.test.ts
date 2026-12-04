import { describe, expect, it } from 'vitest'
import type { Ausleihe, Reservierung } from '../../db/types'
import { amTag, anzeigeStatus, antragFehler, ausleiheVorlage, erinnerungen, monatsTage, passendeReservierung, ueberschneidungen } from './logik'

const r = (p: Partial<Reservierung>): Reservierung => ({
  id: 'r',
  orgId: 'o',
  geraetId: 'g1',
  von: '2026-12-14T07:00:00.000Z',
  bis: '2026-12-15T19:00:00.000Z',
  zweck: 'uebung',
  organisation: 'FF Bergdorf',
  status: 'genehmigt',
  beantragtVon: { name: 'X' },
  beantragtAm: '2026-12-01T10:00:00Z',
  geaendertAm: '2026-12-01T10:00:00Z',
  ...p,
})
const a = (p: Partial<Ausleihe>) => ({ id: 'a', status: 'verliehen', ...p }) as Ausleihe

describe('Status', () => {
  it('ausgegeben/zurück aus der Ausleihe', () => {
    expect(anzeigeStatus(r({}), [])).toBe('genehmigt')
    expect(anzeigeStatus(r({ ausleiheId: 'a' }), [a({})])).toBe('ausgegeben')
    expect(anzeigeStatus(r({ ausleiheId: 'a' }), [a({ status: 'zurueck' })])).toBe('zurueck')
    expect(anzeigeStatus(r({ ausleiheId: 'weg' }), [])).toBe('genehmigt')
    expect(anzeigeStatus(r({ status: 'abgelehnt' }), [])).toBe('abgelehnt')
  })
})

describe('Überschneidungen', () => {
  it('nur aktive, gleiches Gerät, echte Überlappung', () => {
    const alle = [
      r({ id: 'x1', von: '2026-12-15T17:00:00Z', bis: '2026-12-15T20:00:00Z' }),
      r({ id: 'x2', geraetId: 'g2' }),
      r({ id: 'x3', status: 'abgelehnt' }),
      r({ id: 'x4', von: '2026-12-15T19:00:00Z', bis: '2026-12-16T10:00:00Z' }), // beginnt genau beim Ende
    ]
    expect(ueberschneidungen(r({ id: 'neu' }), alle, []).map((x) => x.id)).toEqual(['x1'])
  })
})

describe('Kalender', () => {
  it('Dezember 2026 beginnt Montag 30.11., 5 Wochen', () => {
    const t = monatsTage(2026, 11, new Date(2026, 11, 4))
    expect(t).toHaveLength(35)
    expect(t[0]).toMatchObject({ datum: '2026-11-30', imMonat: false })
    expect(t[1]).toMatchObject({ datum: '2026-12-01', imMonat: true })
    expect(t.find((x) => x.heute)?.datum).toBe('2026-12-04')
    expect(t[5].wochenende).toBe(true)
  })
  it('Reservierung erscheint an jedem berührten Tag', () => {
    const l = [r({ von: new Date(2026, 11, 14, 8).toISOString(), bis: new Date(2026, 11, 15, 20).toISOString() })]
    expect(amTag('2026-12-13', l)).toHaveLength(0)
    expect(amTag('2026-12-14', l)).toHaveLength(1)
    expect(amTag('2026-12-15', l)).toHaveLength(1)
    expect(amTag('2026-12-16', l)).toHaveLength(0)
  })
})

describe('Ausgabe', () => {
  it('passende Reservierung und Vorbelegung', () => {
    const jetzt = new Date('2026-12-10T10:00:00Z')
    const l = [r({ id: 'alt', bis: '2026-12-01T00:00:00Z', von: '2026-11-30T00:00:00Z' }), r({ id: 'ok' }), r({ id: 'weg', ausleiheId: 'a' })]
    expect(passendeReservierung('g1', l, jetzt)?.id).toBe('ok')
    expect(ausleiheVorlage(r({ bemerkung: 'Nachtflug' }))).toMatchObject({ reservierungId: 'r', empfaenger: 'FF Bergdorf', zweck: 'Übung / Ausbildung – Nachtflug', geplanteRueckgabe: '2026-12-15T19:00:00.000Z' })
  })
  it('Erinnerungen', () => {
    const jetzt = new Date('2026-12-14T09:00:00Z')
    const l = [
      r({ id: 'heute', von: '2026-12-14T12:00:00Z', bis: '2026-12-14T18:00:00Z' }),
      r({ id: 'begonnen', von: '2026-12-13T08:00:00Z', bis: '2026-12-16T08:00:00Z' }),
      r({ id: 'antrag', status: 'beantragt' }),
    ]
    const e = erinnerungen(l, [a({ id: 'v', geplanteRueckgabe: '2026-12-13T00:00:00Z' })], jetzt)
    expect(e.ausgabeHeute.map((x) => x.id)).toEqual(['heute'])
    expect(e.nichtAusgegeben.map((x) => x.id)).toEqual(['begonnen'])
    expect(e.offeneAntraege.map((x) => x.id)).toEqual(['antrag'])
    expect(e.rueckgabeUeberfaellig.map((x) => x.id)).toEqual(['v'])
  })
  it('Antragsprüfung', () => {
    expect(antragFehler(r({}))).toBeUndefined()
    expect(antragFehler(r({ bis: '2026-12-13T00:00:00Z' }))).toMatch(/nach/)
    expect(antragFehler(r({ organisation: ' ' }))).toMatch(/Organisation/)
    expect(antragFehler(r({ zweck: 'wartung', organisation: '' }))).toBeUndefined()
  })
})
