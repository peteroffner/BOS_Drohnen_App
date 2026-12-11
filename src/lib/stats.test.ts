import { describe, expect, it } from 'vitest'
import type { Einsatz, FreigabeRegeln, Pilot } from '../db/types'
import { abstandsModus, abstandsRegel, dauerMinuten, formatStunden, sicherheitsabstaende } from './calc'
import { aktuellerPilotId, flugAbschnitte, flugBeteiligte, pilotStatistik, pilotStatus } from './stats'

const heute = new Date('2026-11-12T12:00:00Z')

const pilot = (p: Partial<Pilot> = {}): Pilot => ({
  id: 'p1',
  orgId: 'o',
  vorname: 'Max',
  nachname: 'Muster',
  qualifikationen: [{ id: 'q', typ: 'A2', gueltigBis: '2030-01-01' }],
  freigabe: { erteilt: true },
  aktiv: true,
  erstelltAm: '2026-01-01',
  ...p,
})

const einsatz = (start: string, min: number, art: Einsatz['art'] = 'einsatz'): Einsatz =>
  ({
    id: start,
    orgId: 'o',
    art,
    status: 'abgeschlossen',
    datum: start,
    fluege: [
      {
        id: 'f' + start,
        nr: 1,
        pilotId: 'p1',
        geraetId: 'g1',
        start,
        landung: new Date(new Date(start).getTime() + min * 60000).toISOString(),
        zwischencheck: true,
      },
    ],
  }) as unknown as Einsatz

const regeln: FreigabeRegeln = {
  pflichtQualifikationen: ['A2'],
  mindestFluege: 3,
  zeitraumTage: 90,
  warnungTageVorAblauf: 60,
}

describe('Sicherheitsabstände (Checkliste v9)', () => {
  it('berechnet CV, GRB und Abstand Menschenansammlung', () => {
    const s = sicherheitsabstaende(100)
    expect(s.contingencyVolume).toBe(10)
    expect(s.groundRiskBuffer).toBe(110)
    expect(s.abstandMenschenansammlung).toBe(240)
    expect(s.hoeheUeberschritten).toBe(false)
    expect(sicherheitsabstaende(121).hoeheUeberschritten).toBe(true)
  })
})

describe('Abstände je Rechtsgrundlage', () => {
  it('wählt den Modus aus Rechtsgrundlage und Unterkategorie', () => {
    expect(abstandsModus(undefined)).toBe('formular')
    expect(abstandsModus('bescheid')).toBe('formular')
    expect(abstandsModus('specific_bos', 'A2')).toBe('formular')
    expect(abstandsModus('open')).toBe('open_offen')
    expect(abstandsModus('open', 'A2')).toBe('A2')
  })
  it('Formular-Rechnung bei Bescheid/SPECIFIC', () => {
    const r = abstandsRegel('formular', 100)
    expect(r.werte.map((w) => [w.id, w.meter])).toEqual([
      ['cv', 10],
      ['grb', 110],
      ['menschen', 240],
    ])
  })
  it('OPEN A2: 30 m bzw. Flughöhe (1:1), Langsamflug 5 m', () => {
    expect(abstandsRegel('A2', 20).werte.map((w) => w.meter)).toEqual([30, 5])
    expect(abstandsRegel('A2', 90).werte.map((w) => w.meter)).toEqual([90, 5])
  })
  it('OPEN A3: 150 m zu Gebieten; A1 ohne Abstandswerte', () => {
    expect(abstandsRegel('A3', 50).werte[0]).toMatchObject({ id: 'gebiete', meter: 150 })
    expect(abstandsRegel('A1', 50).werte).toEqual([])
    expect(abstandsRegel('A2', 130).hoeheUeberschritten).toBe(true)
  })
})

describe('Zeiten', () => {
  it('Dauer und Formatierung', () => {
    expect(dauerMinuten('2026-01-01T10:00:00Z', '2026-01-01T10:25:00Z')).toBe(25)
    expect(dauerMinuten('2026-01-01T10:00:00Z')).toBe(0)
    expect(formatStunden(95)).toBe('1:35 h')
  })
})

describe('Pilotenstatistik', () => {
  it('summiert Flüge inkl. vorerfasster Werte', () => {
    const e = [einsatz('2026-11-01T10:00:00Z', 20), einsatz('2025-01-01T10:00:00Z', 30, 'training')]
    const s = pilotStatistik(pilot({ vorerfassteMinuten: 60, vorerfassteFluege: 2 }), e, 90, heute)
    expect(s.gesamt).toEqual({ fluege: 4, minuten: 110 })
    expect(s.einsatz.minuten).toBe(20)
    expect(s.training.minuten).toBe(30)
    expect(s.letzte90Tage.fluege).toBe(1)
  })
})

describe('Pilotenstatus (Ampel)', () => {
  const genug = [1, 2, 3].map((i) => einsatz(`2026-11-0${i}T10:00:00Z`, 10))
  it('grün bei Freigabe, Qualifikation und Praxis', () => {
    expect(pilotStatus(pilot(), genug, regeln, heute).ampel).toBe('gruen')
  })
  it('gelb bei zu wenig Praxis', () => {
    expect(pilotStatus(pilot(), genug.slice(0, 1), regeln, heute).ampel).toBe('gelb')
  })
  it('gelb bei bald ablaufender Qualifikation', () => {
    const p = pilot({ qualifikationen: [{ id: 'q', typ: 'A2', gueltigBis: '2026-12-01' }] })
    expect(pilotStatus(p, genug, regeln, heute).ampel).toBe('gelb')
  })
  it('rot ohne Freigabe oder mit abgelaufener Qualifikation', () => {
    expect(pilotStatus(pilot({ freigabe: { erteilt: false } }), genug, regeln, heute).ampel).toBe('rot')
    const p = pilot({ qualifikationen: [{ id: 'q', typ: 'A2', gueltigBis: '2026-01-01' }] })
    expect(pilotStatus(p, genug, regeln, heute).ampel).toBe('rot')
    expect(pilotStatus(pilot({ qualifikationen: [] }), genug, regeln, heute).ampel).toBe('rot')
  })
})

describe('Pilotwechsel während des Flugs', () => {
  const t = (min: number) => new Date(Date.UTC(2026, 10, 10, 10, 0) + min * 60000).toISOString()
  const flug = (wechsel: { zeit: string; pilotId: string }[], landungMin: number | null = 30) => ({
    pilotId: 'p1',
    start: t(0),
    landung: landungMin === null ? undefined : t(landungMin),
    pilotWechsel: wechsel,
  })

  it('ohne Wechsel: ein Abschnitt, alle Minuten beim Piloten des Flugs', () => {
    expect(flugAbschnitte(flug([]))).toEqual([{ pilotId: 'p1', start: t(0), ende: t(30), minuten: 30 }])
    expect(flugAbschnitte({ pilotId: 'p1', start: t(0), landung: t(30) })).toHaveLength(1)
  })

  it('ein Wechsel teilt die Zeit; Summe = Flugdauer', () => {
    const a = flugAbschnitte(flug([{ zeit: t(13), pilotId: 'p2' }]))
    expect(a.map((x) => [x.pilotId, x.minuten])).toEqual([['p1', 13], ['p2', 17]])
    expect(a[0].ende).toBe(a[1].start)
  })

  it('Rundung: Abschnittsminuten summieren sich exakt auf die Flugminuten', () => {
    const f = { pilotId: 'p1', start: '2026-11-10T10:00:00.000Z', landung: '2026-11-10T10:07:31.000Z', pilotWechsel: [
      { zeit: '2026-11-10T10:02:31.000Z', pilotId: 'p2' },
      { zeit: '2026-11-10T10:05:31.000Z', pilotId: 'p3' },
    ] }
    const a = flugAbschnitte(f)
    expect(a.reduce((s, x) => s + x.minuten, 0)).toBe(dauerMinuten(f.start, f.landung))
  })

  it('A → B → A: ein Beteiligter A mit summierten Minuten', () => {
    const b = flugBeteiligte(flug([{ zeit: t(10), pilotId: 'p2' }, { zeit: t(20), pilotId: 'p1' }]))
    expect(b).toEqual([{ pilotId: 'p1', minuten: 20 }, { pilotId: 'p2', minuten: 10 }])
  })

  it('Reihenfolge im Array egal, Wechsel außerhalb des Flugs werden begrenzt, Wechsel zum selben Piloten ignoriert', () => {
    const a = flugAbschnitte(flug([{ zeit: t(20), pilotId: 'p3' }, { zeit: t(5), pilotId: 'p2' }, { zeit: t(6), pilotId: 'p2' }, { zeit: t(99), pilotId: 'p4' }]))
    expect(a.map((x) => [x.pilotId, x.minuten])).toEqual([['p1', 5], ['p2', 15], ['p3', 10]])
    // Wechsel vor dem Start: erster Pilot hat keine Zeit
    const b = flugAbschnitte(flug([{ zeit: t(-10), pilotId: 'p2' }]))
    expect(b.map((x) => [x.pilotId, x.minuten])).toEqual([['p2', 30]])
  })

  it('laufender Flug: letzter Abschnitt ohne Ende', () => {
    const a = flugAbschnitte(flug([{ zeit: t(8), pilotId: 'p2' }], null))
    expect(a).toHaveLength(2)
    expect(a[1].ende).toBeUndefined()
    expect(a[0].minuten).toBe(8)
  })

  it('aktuellerPilotId: letzter Wechsel nach Zeit, sonst Startpilot', () => {
    expect(aktuellerPilotId(flug([]))).toBe('p1')
    expect(aktuellerPilotId(flug([{ zeit: t(20), pilotId: 'p3' }, { zeit: t(5), pilotId: 'p2' }]))).toBe('p3')
    expect(aktuellerPilotId(flug([{ zeit: t(20), pilotId: 'p3' }, { zeit: t(5), pilotId: 'p2' }]), t(10))).toBe('p2')
  })

  it('pilotStatistik: Zeit anteilig, Flug zählt für jeden beteiligten Piloten, Gerät unverändert', () => {
    const e = einsatz('2026-11-10T10:00:00.000Z', 30)
    e.fluege[0].pilotWechsel = [{ zeit: t(12), pilotId: 'p2' }]
    const s1 = pilotStatistik(pilot({ id: 'p1' }), [e], 90, heute)
    const s2 = pilotStatistik(pilot({ id: 'p2' }), [e], 90, heute)
    expect(s1.gesamt).toEqual({ fluege: 1, minuten: 12 })
    expect(s2.gesamt).toEqual({ fluege: 1, minuten: 18 })
    expect(s2.einsatz).toEqual({ fluege: 1, minuten: 18 })
    expect(s2.imRegelZeitraum.fluege).toBe(1)
    expect(s2.letzterFlug).toBe(e.fluege[0].start)
    expect(pilotStatistik(pilot({ id: 'p3' }), [e], 90, heute).gesamt.fluege).toBe(0)
  })

  it('pilotStatus: Einspringer-Flug zählt für die Mindestflüge', () => {
    const es = [1, 2, 3].map((i) => {
      const e = einsatz(`2026-11-0${i}T10:00:00.000Z`, 20)
      e.fluege[0].pilotId = 'p1'
      e.fluege[0].pilotWechsel = [{ zeit: new Date(Date.parse(e.fluege[0].start) + 5 * 60000).toISOString(), pilotId: 'p2' }]
      return e
    })
    expect(pilotStatus(pilot({ id: 'p2' }), es, regeln, heute).ampel).toBe('gruen')
    expect(pilotStatus(pilot({ id: 'p2' }), es.slice(0, 2), regeln, heute).ampel).toBe('gelb')
  })
})
