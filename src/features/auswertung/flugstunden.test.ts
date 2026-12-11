import { describe, expect, it } from 'vitest'
import type { Einsatz, Geraet, Pilot } from '../../db/types'
import { STANDARD_FREIGABE_REGELN } from '../../lib/useOrg'
import { einsaetzeImZeitraum, jahresZeitraum, pilotTabelle } from './auswertung'
import { erzeugeDemodaten } from './demo'
import { flugstundenPdfDoc } from './export/flugstundenPdf'
import { flugstundenNachweis, pilotFluege, pilotSumme } from './flugstunden'

const heute = new Date('2026-11-12T12:00:00')

const pilot = (id: string, extra: Partial<Pilot> = {}): Pilot => ({
  id,
  orgId: 'o',
  vorname: id.toUpperCase(),
  nachname: `Nach${id}`,
  qualifikationen: [
    { id: 'q1', typ: 'A1_A3', gueltigBis: '2030-01-01T00:00:00.000Z' },
    { id: 'q2', typ: 'A2', gueltigBis: '2026-01-01T00:00:00.000Z' },
  ],
  freigabe: { erteilt: true },
  aktiv: true,
  erstelltAm: '2025-01-01T00:00:00.000Z',
  ...extra,
})

const geraet = { id: 'g', orgId: 'o', name: 'Drohne 1', registrierungsnummer: 'AUT-1', akkus: [] } as unknown as Geraet

/** Einsatz mit Flügen [pilotId, Minuten] – verantwortlicher Pilot in den Rollen ist immer "a" */
const einsatz = (id: string, datum: string, art: Einsatz['art'], fluege: [string, number?][]): Einsatz =>
  ({
    id,
    orgId: 'o',
    art,
    status: 'abgeschlossen',
    datum,
    fluggebiet: `Ort ${id}`,
    gemeinde: 'Musterdorf',
    grund: `Grund ${id}`,
    rollen: { pilot: { pilotId: 'a' }, weiterePiloten: [{ pilotId: 'b' }] },
    ereignisse: [],
    fluege: fluege.map(([pilotId, m], i) => {
      const start = new Date(new Date(datum).getTime() + i * 3600000)
      return {
        id: `${id}-${i}`,
        nr: i + 1,
        pilotId,
        geraetId: 'g',
        start: start.toISOString(),
        landung: m === undefined ? undefined : new Date(start.getTime() + m * 60000).toISOString(),
        zwischencheck: false,
      }
    }),
  }) as unknown as Einsatz

const piloten = [pilot('a', { vorerfassteMinuten: 600, vorerfassteFluege: 20, dienstgrad: 'OBI' }), pilot('b'), pilot('c', { aktiv: false })]
const alle = [
  einsatz('e1', '2026-03-01T10:00:00', 'einsatz', [['a', 30], ['b', 20], ['b', 10]]),
  einsatz('e2', '2026-04-01T10:00:00', 'training', [['a', 15], ['a']]), // zweiter Flug läuft noch
  einsatz('e3', '2026-05-01T10:00:00', 'checkflug', [['b', 5]]),
  einsatz('e0', '2025-12-01T10:00:00', 'einsatz', [['a', 60]]), // außerhalb 2026
]
const imZr = einsaetzeImZeitraum(alle, jahresZeitraum(2026))

describe('Flugstunden je Pilot', () => {
  it('zählt nach flug.pilotId, nicht nach Rollen (mehrere Piloten je Einsatz)', () => {
    const fa = pilotFluege('a', imZr, [geraet])
    expect(fa.map((f) => f.minuten)).toEqual([30, 15])
    expect(fa[0]).toMatchObject({ einsatzId: 'e1', geraet: 'Drohne 1 (AUT-1)', ort: 'Ort e1, Musterdorf', art: 'einsatz', bezeichnung: 'Grund e1' })
    expect(pilotFluege('b', imZr, [geraet]).map((f) => f.minuten)).toEqual([20, 10, 5])
    expect(pilotFluege('c', imZr, [geraet])).toEqual([])
  })

  it('Summenzeile der Pilotentabelle = Summe aller Piloten, getrennt nach Art', () => {
    const s = pilotSumme(pilotTabelle(piloten, alle, imZr, STANDARD_FREIGABE_REGELN, heute))
    expect(s).toEqual({ fluege: 5, minuten: 80, minutenEinsatz: 60, minutenTraining: 20, fluegeEinsatz: 3, fluegeTraining: 2 })
  })

  it('Nachweis: Summen, vorerfasste Stunden separat, Qualifikationsstatus', () => {
    const [a] = flugstundenNachweis(piloten, alle, imZr, [geraet], STANDARD_FREIGABE_REGELN, 'a', heute)
    expect(a.pilot.id).toBe('a')
    expect(a.summe).toEqual({ fluege: 2, minuten: 45 })
    expect(a.einsatz).toEqual({ fluege: 1, minuten: 30 })
    expect(a.training).toEqual({ fluege: 1, minuten: 15 })
    expect(a.vorerfasst).toEqual({ fluege: 20, minuten: 600 })
    // laufend: vorerfasst + alle App-Flüge (auch 2025)
    expect(a.gesamtLaufend).toEqual({ fluege: 23, minuten: 705 })
    expect(a.qualifikationen.map((q) => q.status)).toEqual(['abgelaufen', 'gueltig'])
    expect(a.ampel).toBe('gelb') // keine Flüge in den letzten 90 Tagen → Flugpraxis-Hinweis
  })

  it('alle Piloten: aktive + inaktive nur mit Flügen, nach Nachname sortiert', () => {
    const n = flugstundenNachweis(piloten, alle, imZr, [geraet], STANDARD_FREIGABE_REGELN, undefined, heute)
    expect(n.map((x) => x.pilot.id)).toEqual(['a', 'b'])
    const mitC = flugstundenNachweis(piloten, [...alle, einsatz('e4', '2026-06-01T10:00:00', 'training', [['c', 12]])], [...imZr, einsatz('e4', '2026-06-01T10:00:00', 'training', [['c', 12]])], [geraet], STANDARD_FREIGABE_REGELN, undefined, heute)
    expect(mitC.map((x) => x.pilot.id)).toEqual(['a', 'b', 'c'])
  })

  it('PDF-Dokument: je Pilot ein Abschnitt mit Seitenumbruch und Unterschriftsfeld', () => {
    const d = erzeugeDemodaten('org', heute)
    const z = einsaetzeImZeitraum(d.einsaetze, jahresZeitraum(2026))
    const n = flugstundenNachweis(d.piloten, d.einsaetze, z, d.geraete, STANDARD_FREIGABE_REGELN, undefined, heute)
    expect(n.length).toBeGreaterThan(1)
    const doc = flugstundenPdfDoc(n, { name: 'FF Test' }, '2026', heute)
    const json = JSON.stringify(doc.content)
    expect(json.match(/"pageBreak":"before"/g)).toHaveLength(n.length - 1)
    expect(json.match(/Bestätigt \(Kommandant\)/g)).toHaveLength(n.length)
    expect(json).toContain('Vorerfasste Flugstunden')
  })
})

describe('Pilotwechsel im Flugstundennachweis', () => {
  /** e5: Flug von a (30 min), nach 12 min übernimmt b; e6: normaler Flug von b (10 min) */
  const wechselEinsatz = (() => {
    const e = einsatz('e5', '2026-06-01T10:00:00', 'einsatz', [['a', 30]])
    e.fluege[0].pilotWechsel = [{ zeit: new Date(new Date(e.fluege[0].start).getTime() + 12 * 60000).toISOString(), pilotId: 'b' }]
    return e
  })()
  const es = [wechselEinsatz, einsatz('e6', '2026-06-02T10:00:00', 'training', [['b', 10]])]

  it('Anteil je Pilot, Flug zählt für beide, Summe = Flugdauer', () => {
    const fa = pilotFluege('a', es, [geraet])
    const fb = pilotFluege('b', es, [geraet])
    expect(fa.map((f) => [f.minuten, f.gesamtMinuten, f.geteilt])).toEqual([[12, 30, true]])
    expect(fb.map((f) => [f.minuten, f.gesamtMinuten, f.geteilt])).toEqual([[18, 30, true], [10, 10, false]])
    expect(fa[0].minuten + fb[0].minuten).toBe(30)
  })

  it('Nachweis-Summen und PDF-Hinweis', () => {
    const [a, b] = flugstundenNachweis(piloten, es, es, [geraet], STANDARD_FREIGABE_REGELN, undefined, heute)
    expect(a.einsatz).toEqual({ fluege: 1, minuten: 12 })
    expect(b.einsatz).toEqual({ fluege: 1, minuten: 18 })
    expect(b.training).toEqual({ fluege: 1, minuten: 10 })
    expect(a.gesamtLaufend.minuten).toBe(600 + 12)
    const json = JSON.stringify(flugstundenPdfDoc([a, b], { name: 'FF Test' }, '2026', heute).content)
    expect(json).toContain('Pilotwechsel: Anteil an Flug von')
  })
})

