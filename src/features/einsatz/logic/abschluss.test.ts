import { describe, expect, it } from 'vitest'
import type { Einsatz, Pilot } from '../../../db/types'
import { CHECKLISTE_V9 } from '../../../templates/checkliste_v9'
import {
  abschlussHindernisseNeu,
  fehlendeUnterschriften,
  GK_KEY,
  setzeUnterschrift,
  unterschriftFuer,
  unterschriftSlots,
  weitereUnterschriften,
  zeigeUnterschriftSlots,
} from './abschluss'
import { neuerEinsatz } from './einsatz'
import { alteEinsatzendeEintraege, einsatzendeVollstaendig, einsatzendeZeilen } from './einsatzende'
import { schritte } from './schritte'

const pilot = (id: string, vorname: string, nachname: string, dienstgrad?: string): Pilot => ({
  id,
  orgId: 'o',
  vorname,
  nachname,
  dienstgrad,
  qualifikationen: [],
  freigabe: { erteilt: true },
  aktiv: true,
  erstelltAm: '2026-01-01',
})
const PILOTEN = [pilot('p1', 'Markus', 'Huber', 'OBI'), pilot('p2', 'Lukas', 'Pichler', 'FM'), pilot('p3', 'Sabine', 'Leitner')]

function einsatz(patch: Partial<Einsatz> = {}): Einsatz {
  return { ...neuerEinsatz('e1', 'o', '2026-11-20T10:00:00.000Z'), ...patch }
}
const flug = (nr: number, pilotId: string) => ({ id: `f${nr}`, nr, pilotId, geraetId: 'g', start: '2026-11-20T10:00:00.000Z', landung: '2026-11-20T10:10:00.000Z', zwischencheck: false })
const BILD = 'data:image/png;base64,AAAA'

describe('unterschriftSlots', () => {
  it('Pilot, weitere Piloten (Liste/Freitext), Piloten aus Flügen und Gruppenkommandant', () => {
    const e = einsatz({
      rollen: {
        pilot: { pilotId: 'p1', name: '' },
        weiterePiloten: [{ name: 'Gast Pilot' }, { pilotId: 'p1', name: 'OBI Markus Huber' }],
        teamleiter: { pilotId: 'p2', name: '' },
      },
      fluege: [flug(1, 'p1'), flug(2, 'p3')],
    })
    const s = unterschriftSlots(e, PILOTEN)
    expect(s.map((x) => [x.rolle, x.name])).toEqual([
      ['pilot', 'OBI Markus Huber'],
      ['pilot', 'Gast Pilot'],
      ['pilot', 'Sabine Leitner'],
      ['gruppenkommandant', 'FM Lukas Pichler'],
    ])
    expect(s[3].nameAenderbar).toBe(true)
    expect(s[0].nameAenderbar).toBe(false)
  })

  it('Pilot aus Flug, der schon als Freitext mit gleichem Namen eingetragen ist, nicht doppelt', () => {
    const e = einsatz({ rollen: { pilot: { name: 'FM Lukas Pichler' } }, fluege: [flug(1, 'p2')] })
    expect(unterschriftSlots(e, PILOTEN).filter((s) => s.rolle === 'pilot')).toHaveLength(1)
  })

  it('ohne Piloten: ein Pilot-Feld mit freiem Namen', () => {
    const s = unterschriftSlots(einsatz(), PILOTEN)
    expect(s.map((x) => x.rolle)).toEqual(['pilot', 'gruppenkommandant'])
    expect(s[0].nameAenderbar).toBe(true)
    // Name nachträglich setzen → Slot folgt der gespeicherten Unterschrift
    const e = einsatz({ unterschriften: setzeUnterschrift(undefined, s[0], { name: 'Max Muster' }, 'z') })
    const s2 = unterschriftSlots(e, PILOTEN)
    expect(s2[0].name).toBe('Max Muster')
    expect(unterschriftFuer(e, s2[0])?.name).toBe('Max Muster')
  })
})

describe('setzeUnterschrift / Abschluss-Hindernisse', () => {
  it('Abschluss erst, wenn alle Unterschriften vorliegen', () => {
    let e = einsatz({ rollen: { pilot: { pilotId: 'p1', name: '' }, weiterePiloten: [{ pilotId: 'p2', name: '' }], teamleiter: { name: 'HBI Josef Maier' } }, fluege: [flug(1, 'p1')] })
    const slots = unterschriftSlots(e, PILOTEN)
    expect(fehlendeUnterschriften(e, PILOTEN)).toHaveLength(3)
    expect(abschlussHindernisseNeu(e, PILOTEN, false)).toEqual([
      'Unterschrift fehlt: Pilot OBI Markus Huber',
      'Unterschrift fehlt: Pilot FM Lukas Pichler',
      'Unterschrift fehlt: Gruppenkommandant HBI Josef Maier',
    ])
    for (const s of slots) e = { ...e, unterschriften: setzeUnterschrift(e.unterschriften, s, { dataUrl: BILD }, '2026-11-20T12:00:00.000Z') }
    expect(e.unterschriften).toHaveLength(3)
    expect(e.unterschriften!.find((u) => u.rolle === 'pilot' && u.pilotId === 'p2')?.name).toBe('FM Lukas Pichler')
    expect(abschlussHindernisseNeu(e, PILOTEN, false)).toEqual([])
    // alte Einzel-Unterschrift zählt nicht mehr
    expect(abschlussHindernisseNeu(einsatz({ fluege: [flug(1, 'p1')], unterschrift: { name: 'x', dataUrl: BILD, zeit: 'z' } }), PILOTEN, false)).toContain(
      'Unterschrift fehlt: Pilot OBI Markus Huber',
    )
  })

  it('Gruppenkommandant: Name änderbar, Bild bleibt; Löschen entfernt nur das Bild', () => {
    const e = einsatz({ rollen: { teamleiter: { name: 'A' } } })
    const gk = unterschriftSlots(e, PILOTEN).find((s) => s.key === GK_KEY)!
    let l = setzeUnterschrift(undefined, gk, { dataUrl: BILD }, 't1')
    l = setzeUnterschrift(l, gk, { name: 'B' }, 't2')
    expect(l).toEqual([{ rolle: 'gruppenkommandant', name: 'B', dataUrl: BILD, zeit: 't1' }])
    l = setzeUnterschrift(l, gk, { dataUrl: '' }, 't3')
    expect(l[0].dataUrl).toBe('')
    expect(l[0].name).toBe('B')
  })

  it('laufender Flug / kein Flug', () => {
    const e = einsatz({ fluege: [{ ...flug(1, 'p1'), landung: undefined }] })
    expect(abschlussHindernisseNeu(e, PILOTEN, false)).toContain('Es läuft noch ein Flug – zuerst landen')
    expect(abschlussHindernisseNeu(einsatz(), PILOTEN, false)).toContain('Kein Flug erfasst – „ohne Flug abschließen“ bestätigen')
    expect(abschlussHindernisseNeu(einsatz(), PILOTEN, true)).not.toContain('Kein Flug erfasst – „ohne Flug abschließen“ bestätigen')
  })

  it('nicht mehr zugeordnete Unterschriften und alte Einsätze', () => {
    const e = einsatz({ unterschriften: [{ rolle: 'pilot', pilotId: 'p9', name: 'Weg', dataUrl: BILD, zeit: 'z' }] })
    expect(weitereUnterschriften(e, PILOTEN).map((u) => u.name)).toEqual(['Weg'])
    expect(zeigeUnterschriftSlots(einsatz({ status: 'abgeschlossen', unterschrift: { name: 'x', dataUrl: BILD, zeit: 'z' } }))).toBe(false)
    expect(zeigeUnterschriftSlots(einsatz({ status: 'nachbereitung', unterschrift: { name: 'x', dataUrl: BILD, zeit: 'z' } }))).toBe(true)
  })
})

describe('Einsatzende', () => {
  it('Zeilen und Vollständigkeit', () => {
    expect(einsatzendeZeilen({}).map((z) => z.key)).toEqual(['einsatzleiter', 'baz'])
    expect(einsatzendeZeilen({ flugdienstAktiv: true }).map((z) => z.key)).toEqual(['einsatzleiter', 'flugdienst', 'baz'])
    expect(einsatzendeZeilen({}).find((z) => z.key === 'baz')?.eingerueckt).toBe(true)
    expect(einsatzendeVollstaendig({ einsatzleiter: 'a' })).toBe(false)
    expect(einsatzendeVollstaendig({ einsatzleiter: 'a', baz: 'b' })).toBe(true)
    expect(einsatzendeVollstaendig({ einsatzleiter: 'a', baz: 'b', flugdienstAktiv: true })).toBe(false)
    expect(einsatzendeVollstaendig({ einsatzleiter: 'a', baz: 'b', flugdienstAktiv: true, flugdienst: 'c' })).toBe(true)
  })

  it('frühere Erfassung nur, wenn vorhanden', () => {
    expect(alteEinsatzendeEintraege({ einsatzleiter: 'a' })).toEqual([])
    expect(alteEinsatzendeEintraege({ leitstelle: 'x', andereLfz: 'y' }).map((a) => a.label)).toEqual(['Abmeldung bei der Leitstelle', 'Abmeldung bei anderen LFZ-Betreibern'])
  })

  it('Schritt 6 erledigt: Einsatzleiter + BAZ (Flugdienst nur, wenn beteiligt)', () => {
    const s6 = (e: Einsatz) => schritte(e, CHECKLISTE_V9)[5].erledigt
    expect(s6(einsatz({ status: 'nachbereitung', einsatzende: { einsatzleiter: 'a' } }))).toBe(false)
    expect(s6(einsatz({ status: 'nachbereitung', einsatzende: { einsatzleiter: 'a', baz: 'b' } }))).toBe(true)
    expect(s6(einsatz({ status: 'nachbereitung', einsatzende: { einsatzleiter: 'a', baz: 'b', flugdienstAktiv: true } }))).toBe(false)
    // alte, abgeschlossene Einsätze
    expect(s6(einsatz({ status: 'abgeschlossen', einsatzende: { leitstelle: 'a' } }))).toBe(true)
  })
})
