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
