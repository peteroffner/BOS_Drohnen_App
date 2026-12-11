import { describe, expect, it } from 'vitest'
import type { ChecklistVorlage, Einsatz, Pilot } from '../../../db/types'
import { neuerEinsatz } from '../../einsatz/logic/einsatz'
import { einsatzPdfDoc, itemInhalt } from './einsatzPdf'

const BILD = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const P: Pilot[] = [
  { id: 'p1', orgId: 'o', vorname: 'Markus', nachname: 'Huber', dienstgrad: 'OBI', qualifikationen: [], freigabe: { erteilt: true }, aktiv: true, erstelltAm: '' },
  { id: 'p2', orgId: 'o', vorname: 'Lukas', nachname: 'Pichler', qualifikationen: [], freigabe: { erteilt: true }, aktiv: true, erstelltAm: '' },
]

/** Alle Texte aus der Dokumentdefinition (rekursiv) */
function texte(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x)
  else if (Array.isArray(x)) for (const y of x) texte(y, out)
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== 'image' && k !== 'svg') texte(v, out)
  return out
}
const bilder = (x: unknown): string[] => JSON.stringify(x).match(/"image":"data:image\/png[^"]*"/g) ?? []

function einsatz(patch: Partial<Einsatz> = {}): Einsatz {
  return { ...neuerEinsatz('e1', 'o', '2026-11-20T10:00:00.000Z'), ...patch }
}

describe('einsatzPdfDoc – neue Felder', () => {
  it('weitere Piloten, BOS-Flug, Einsatzende neu, Unterschriften, Abschlussbestätigung', () => {
    const e = einsatz({
      rechtsgrundlage: 'bos_flug',
      rollen: { pilot: { pilotId: 'p1', name: '' }, weiterePiloten: [{ pilotId: 'p2', name: '' }, { name: 'Gast Pilot' }], teamleiter: { name: 'HBI Josef Maier' } },
      einsatzende: { einsatzleiter: '2026-11-20T11:00:00.000Z', flugdienstAktiv: true, flugdienst: '2026-11-20T11:05:00.000Z', baz: '2026-11-20T11:30:00.000Z' },
      unterschriften: [
        { rolle: 'pilot', pilotId: 'p1', name: 'OBI Markus Huber', dataUrl: BILD, zeit: '2026-11-20T12:00:00.000Z' },
        { rolle: 'gruppenkommandant', name: 'HBI Josef Maier', dataUrl: BILD, zeit: '2026-11-20T12:01:00.000Z' },
      ],
      abschlussBestaetigung: { geraetEinsatzbereit: false, geraetInStationierung: true },
    })
    const doc = einsatzPdfDoc({ einsatz: e, piloten: P, geraete: [] })
    const t = texte(doc.content).join('\n')
    expect(t).toContain('Weitere Piloten')
    expect(t).toContain('Lukas Pichler, Gast Pilot')
    expect(t).toContain('BOS-Flug')
    expect(t).toContain('Abmeldung Einsatzleiter / Einsatzleitung – 20.11.2026')
    expect(t).toContain('Abmeldung Luftfahrzeuge / Bereichseinsatzleitung Flugdienst – ')
    expect(t).toContain('Eingerückt / einsatzbereit an BAZ gemeldet – ')
    expect(t).not.toContain('frühere Erfassung')
    expect(t).toContain('Drohne wieder einsatzbereit')
    expect(t).toContain('Drohne wieder in der Stationierungsfeuerwehr')
    expect(t).toContain('Gruppenkommandant')
    // 2 Bilder, Lukas Pichler + Gast Pilot noch offen
    expect(bilder(doc.content)).toHaveLength(2)
    expect(t).toMatch(/Lukas Pichler {2}\(nicht unterschrieben\)/)
    expect(t).toMatch(/Gast Pilot {2}\(nicht unterschrieben\)/)
  })

  it('alte Erfassung (Einsatzende, Einzel-Unterschrift) wird weiter ausgegeben', () => {
    const e = einsatz({
      status: 'abgeschlossen',
      einsatzende: { einsatzleiter: '2026-11-20T11:00:00.000Z', leitstelle: '2026-11-20T11:10:00.000Z' },
      unterschrift: { name: 'Alt Pilot', dataUrl: BILD, zeit: '2026-11-20T12:00:00.000Z' },
    })
    const doc = einsatzPdfDoc({ einsatz: e, piloten: P, geraete: [] })
    const t = texte(doc.content).join('\n')
    expect(t).toContain('Abmeldung bei der Leitstelle – 20.11.2026')
    expect(t).toContain('(frühere Erfassung)')
    expect(t).toContain('Pilot (frühere Erfassung)')
    expect(t).not.toContain('Gruppenkommandant')
    expect(bilder(doc.content)).toHaveLength(1)
  })

  it('Checklisten-Typ „mehrfach“ mit Optionen und Unterpunkt wird generisch gerendert', () => {
    const vorlage: ChecklistVorlage = {
      id: 't',
      name: 'Test',
      version: '1',
      quelle: '',
      sektionen: [
        {
          id: 's',
          titel: 'Vorbereitung',
          phase: 'vorbereitung',
          items: [
            {
              id: 'v8',
              nr: '8',
              label: 'Flugeinsatzstellen informieren',
              typ: 'mehrfach',
              optionen: [
                { id: 'a', label: 'Einsatzleitung' },
                { id: 'b', label: 'Bereichseinsatzleitung Flugdienst' },
              ],
              unterpunkte: [{ id: 'v8s', label: 'Sonstige', typ: 'text' }],
            },
          ],
        },
      ],
    }
    const it8 = vorlage.sektionen[0].items[0]
    const inhalt = itemInhalt(it8, { v8: ['b'], v8s: 'Polizeihubschrauber' }, new Set())
    const t = texte(inhalt).join('\n')
    expect(t).toContain('8. Flugeinsatzstellen informieren')
    expect(t).toContain('Einsatzleitung')
    expect(t).toContain('Bereichseinsatzleitung Flugdienst')
    expect(t).toContain('Polizeihubschrauber')
    // Kästchen: nur die gewählte Option angehakt (polyline = Haken)
    const haken = inhalt.map((c) => JSON.stringify(c).includes('polyline'))
    expect(haken).toEqual([false, false, true, false])
    const doc = einsatzPdfDoc({ einsatz: einsatz({ antworten: { v8: ['a', 'b'] } }), piloten: P, geraete: [], vorlage })
    expect(texte(doc.content).join('\n')).toContain('Flugeinsatzstellen informieren')
  })
})

describe('einsatzPdfDoc – Startpunkt, Pilotwechsel, Spannung, Änderungen', () => {
  const flug = (extra: Record<string, unknown> = {}) => ({
    id: 'f1',
    nr: 1,
    pilotId: 'p1',
    geraetId: 'g1',
    start: '2026-11-20T10:00:00.000Z',
    landung: '2026-11-20T10:30:00.000Z',
    zwischencheck: false,
    ...extra,
  })
  /** Tabellen der Dokumentdefinition: jede Zeile muss so viele Zellen wie Spalten haben (pdfmake) */
  const tabellen = (x: unknown, out: { widths: unknown[]; body: unknown[][] }[] = []) => {
    if (Array.isArray(x)) x.forEach((y) => tabellen(y, out))
    else if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>
      if (o.table) out.push(o.table as { widths: unknown[]; body: unknown[][] })
      for (const v of Object.values(o)) if (v && typeof v === 'object') tabellen(v, out)
    }
    return out
  }

  it('Startpunkt je Flug, Pilotwechsel mit Minuten; keine Spannungsspalte ohne Werte', () => {
    const e = einsatz({
      fluege: [flug({ startpunkt: { bezeichnung: 'Einsatzabschnitt 1', position: { lat: 47.1, lng: 13.2 } }, pilotWechsel: [{ zeit: '2026-11-20T10:12:00.000Z', pilotId: 'p2' }] })],
    })
    const doc = einsatzPdfDoc({ einsatz: e, piloten: P, geraete: [] })
    const t = texte(doc.content).join('\n')
    expect(t).toContain('Einsatzabschnitt 1 · 47.10000, 13.20000')
    expect(t).toMatch(/Wechsel: .*Markus Huber \(12 min\) → .*Lukas Pichler \(18 min\)/)
    expect(t).not.toContain('Spannung vor / nach')
    for (const tb of tabellen(doc.content)) for (const z of tb.body) expect(z).toHaveLength(tb.widths.length)
  })

  it('alte Spannungswerte werden weiter angezeigt', () => {
    const e = einsatz({ fluege: [flug({ spannungVor: 25.2, spannungNach: 22.1 })] })
    const doc = einsatzPdfDoc({ einsatz: e, piloten: P, geraete: [] })
    const t = texte(doc.content).join('\n')
    expect(t).toContain('Spannung vor / nach')
    expect(t).toContain('25,2 V / 22,1 V')
    for (const tb of tabellen(doc.content)) for (const z of tb.body) expect(z).toHaveLength(tb.widths.length)
  })

  it('Änderungen nach Abschluss, chronologisch', () => {
    const e = einsatz({
      status: 'abgeschlossen',
      aenderungen: [
        { id: 'a2', zeit: '2026-11-22T09:00:00.000Z', autor: 'Admin B', kommentar: 'Landezeit korrigiert' },
        { id: 'a1', zeit: '2026-11-21T09:00:00.000Z', autor: 'Admin A', userId: 'u-geheim', kommentar: 'Pilot ergänzt' },
      ],
    })
    const t = texte(einsatzPdfDoc({ einsatz: e, piloten: P, geraete: [] }).content).join('\n')
    expect(t).toContain('Änderungen nach Abschluss')
    expect(t.indexOf('Pilot ergänzt')).toBeLessThan(t.indexOf('Landezeit korrigiert'))
    expect(t).not.toContain('u-geheim')
    expect(texte(einsatzPdfDoc({ einsatz: einsatz(), piloten: P, geraete: [] }).content).join('\n')).not.toContain('Änderungen nach Abschluss')
  })
})
