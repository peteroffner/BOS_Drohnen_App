import { describe, expect, it } from 'vitest'
import type { Einsatz, Flug, LageTeamStatus, Pilot } from '../../db/types'
import {
  auftraegeSortieren,
  effektiverStatus,
  geometriePruefen,
  detailsPruefen,
  lageRechte,
  leiterAusKandidat,
  leiterKandidaten,
  leiterAusGast,
  zugaengeOhneProfil,
  loeschZeitpunkt,
  punktEinfuegen,
  punktEntfernen,
  punktVerschieben,
  teamId,
  teamsZusammenfuehren,
  text,
  zielGroesse,
} from './logik'

const flug = (start: string, landung?: string) => ({ start, landung }) as Flug
const einsatz = (id: string, extra: Partial<Einsatz> = {}) => ({ id, fluege: [], geraetIds: [], ...extra }) as unknown as Einsatz

describe('Validierung', () => {
  it('text: trimmt, Pflicht, Länge', () => {
    expect(text('  a ', 'X', 5)).toBe('a')
    expect(text('   ', 'X', 5)).toBeUndefined()
    expect(() => text('', 'X', 5, true)).toThrow('X fehlt')
    expect(() => text('123456', 'X', 5)).toThrow('zu lang')
  })
  it('Geometrie: Koordinatenbereich und Punktzahl', () => {
    const p = { lat: 47, lng: 15 }
    expect(geometriePruefen({ typ: 'punkt', ...p })).toEqual({ typ: 'punkt', ...p })
    expect(() => geometriePruefen({ typ: 'punkt', lat: 91, lng: 0 })).toThrow()
    expect(() => geometriePruefen({ typ: 'punkt', lat: NaN, lng: 0 })).toThrow()
    expect(() => geometriePruefen({ typ: 'polygon', punkte: [p, p] })).toThrow('mindestens 3')
    expect(() => geometriePruefen({ typ: 'polygon', punkte: Array(201).fill(p) })).toThrow('höchstens 200')
    expect(geometriePruefen({ typ: 'polygon', punkte: Array(200).fill(p) }).typ).toBe('polygon')
  })
})

describe('Rechte', () => {
  const lage = { status: 'aktiv' as const, einsatzleiter: { userId: 'el', name: 'EL' } }
  const r = (rolle: 'admin' | 'teamleiter' | 'pilot' | 'leser' | null, userId = 'u', entzogen: string[] = []) =>
    lageRechte(lage, { rolle, userId, entzogen })
  it('Rollen', () => {
    expect(r('teamleiter')).toMatchObject({ fuehren: true, melden: true })
    expect(r('pilot')).toMatchObject({ fuehren: false, melden: true })
    expect(r('leser')).toMatchObject({ fuehren: false, melden: false })
    expect(r(null)).toMatchObject({ fuehren: true, melden: true })
  })
  it('Einsatzleiter führt auch als leser', () => {
    expect(r('leser', 'el')).toMatchObject({ fuehren: true, melden: true })
  })
  it('Freischaltungen schränken ein, auch für den Einsatzleiter', () => {
    expect(r('leser', 'el', ['modul.einsatzleitung'])).toMatchObject({ fuehren: false, melden: false })
    expect(r('teamleiter', 'u', ['lage.fuehren'])).toMatchObject({ fuehren: false, melden: true })
    expect(r('pilot', 'u', ['lage.melden'])).toMatchObject({ melden: false })
    expect(r('admin', 'u', ['modul.einsatzleitung'])).toMatchObject({ fuehren: true })
  })
  it('beendet: nur Admin reaktiviert, bearbeitet nach und löscht', () => {
    const b = { ...lage, status: 'beendet' as const }
    expect(lageRechte(b, { rolle: 'admin' })).toEqual({ fuehren: true, melden: true, reaktivieren: true, nachbearbeiten: true, loeschen: true })
    const nichts = { fuehren: false, melden: false, reaktivieren: false, nachbearbeiten: false, loeschen: false }
    expect(lageRechte(b, { rolle: 'teamleiter' })).toEqual(nichts)
    expect(lageRechte(b, { rolle: 'leser', userId: 'el' })).toEqual(nichts)
    expect(lageRechte(lage, { rolle: 'teamleiter' }).loeschen).toBe(false)
    expect(lageRechte(undefined, { rolle: 'admin' }).fuehren).toBe(false)
  })
})

describe('Teamstatus', () => {
  const m = (status: LageTeamStatus['status'], statusZeit = '2026-01-01T10:00:00Z') => ({ status, statusZeit })
  it('offener Flug = fliegt, landet nach dem Start bleibt', () => {
    const e = einsatz('e', { lageId: 'L', fluege: [flug('2026-01-01T10:30:00Z')] })
    expect(effektiverStatus('L', undefined, e)).toBe('fliegt')
    expect(effektiverStatus('L', m('pause'), e)).toBe('fliegt')
    expect(effektiverStatus('L', m('landet', '2026-01-01T10:40:00Z'), e)).toBe('landet')
    expect(effektiverStatus('L', m('landet'), e)).toBe('fliegt')
  })
  it('veraltetes „fliegt“ nach Landung = bereit', () => {
    const e = einsatz('e', { lageId: 'L', fluege: [flug('2026-01-01T10:05:00Z', '2026-01-01T10:20:00Z')] })
    expect(effektiverStatus('L', m('fliegt'), e)).toBe('bereit')
    expect(effektiverStatus('L', m('akku'), e)).toBe('akku')
    expect(effektiverStatus('L', undefined, undefined)).toBe('bereit')
  })
  it('abgemeldet gilt, wenn der Einsatz nicht mehr zur Lage gehört', () => {
    const e = einsatz('e', { lageId: 'andere', fluege: [flug('2026-01-01T10:30:00Z')] })
    expect(effektiverStatus('L', m('abgemeldet'), e)).toBe('abgemeldet')
  })
  it('Zusammenführen: Einsätze mit lageId und reine Meldungen', () => {
    const meldung = { id: teamId('L', 'b'), lageId: 'L', einsatzId: 'b', status: 'akku', teamName: 'Hornisse 2' } as LageTeamStatus
    const teams = teamsZusammenfuehren('L', [meldung], [einsatz('a', { lageId: 'L', geraetIds: ['g'] }), einsatz('b'), einsatz('c')], new Map([['g', 'Hornisse 1']]))
    expect(teams.map((t) => [t.einsatzId, t.teamName, t.status])).toEqual([
      ['a', 'Hornisse 1', 'bereit'],
      ['b', 'Hornisse 2', 'akku'],
    ])
  })
})

describe('Sonstiges', () => {
  it('Aufträge: offen vor erledigt, dringend zuerst', () => {
    const a = (id: string, status: string, prioritaet: string) => ({ id, status, prioritaet, erteiltAm: '2026' }) as never
    const sortiert = auftraegeSortieren([a('1', 'erledigt', 'dringend'), a('2', 'offen', 'normal'), a('3', 'in_arbeit', 'dringend')])
    expect(sortiert.map((x) => x.id)).toEqual(['3', '2', '1'])
  })
  it('Löschzeitpunkt = 7 Tage', () => {
    expect(loeschZeitpunkt('2026-12-29T10:00:00.000Z')).toBe('2027-01-05T10:00:00.000Z')
  })
  it('Zielgröße', () => {
    expect(zielGroesse(4000, 3000)).toEqual({ breite: 2048, hoehe: 1536 })
    expect(zielGroesse(800, 600)).toEqual({ breite: 800, hoehe: 600 })
  })
})

describe('Polygon bearbeiten', () => {
  const p = [
    { lat: 0, lng: 0 },
    { lat: 0, lng: 2 },
    { lat: 2, lng: 2 },
  ]
  it('Punkt in der Kantenmitte einfügen, auch auf der schließenden Kante', () => {
    expect(punktEinfuegen(p, 0)).toEqual([p[0], { lat: 0, lng: 1 }, p[1], p[2]])
    expect(punktEinfuegen(p, 2)).toEqual([...p, { lat: 1, lng: 1 }])
    expect(punktEinfuegen(p, 3)).toEqual(p)
    expect(punktEinfuegen(Array(200).fill(p[0]), 0)).toHaveLength(200)
  })
  it('entfernen lässt mindestens 3 Punkte, verschieben ändert nur einen', () => {
    expect(punktEntfernen(p, 0)).toEqual(p)
    expect(punktEntfernen(punktEinfuegen(p, 0), 1)).toEqual(p)
    expect(punktVerschieben(p, 1, { lat: 5, lng: 6 })).toEqual([p[0], { lat: 5, lng: 6 }, p[2]])
    expect(p[1]).toEqual({ lat: 0, lng: 2 })
  })
})

describe('Einsatzleiter aus Piloten', () => {
  const pilot = (id: string, vorname: string, nachname: string, dienstgrad?: string, aktiv = true) =>
    ({ id, vorname, nachname, dienstgrad, aktiv }) as Pilot
  const piloten = [pilot('b', 'Erika', 'Muster', 'HBM'), pilot('a', 'Max', 'Huber'), pilot('c', 'Alt', 'Weg', 'FM', false)]
  it('„Dienstgrad Vorname Nachname“, nur aktive, mit verknüpftem Zugang', () => {
    expect(leiterKandidaten(piloten, new Map([['b', 'u1']]))).toEqual([
      { pilotId: 'a', name: 'Max Huber', userId: undefined },
      { pilotId: 'b', name: 'HBM Erika Muster', userId: 'u1' },
    ])
  })
  it('Zugänge ohne Pilotprofil bleiben wählbar und bekommen userId (extern)', () => {
    const kandidaten = leiterKandidaten(piloten, new Map([['b', 'u1']]))
    const gaeste = zugaengeOhneProfil(
      [
        { user_id: 'u1', pilot_id: 'b', anzeigename: 'erika' },
        { user_id: 'u2', pilot_id: null, anzeigename: ' Gast Feuerwehr ' },
        { user_id: 'u3', pilot_id: null, anzeigename: null, email: 'bezirk@example.org' },
        { user_id: 'u4', pilot_id: 'c', anzeigename: 'Inaktiv' },
      ],
      kandidaten,
    )
    expect(gaeste.map((g) => g.name)).toEqual(['bezirk', 'Gast Feuerwehr', 'Inaktiv'])
    expect(leiterAusGast(gaeste[1])).toEqual({ userId: 'u2', name: 'Gast Feuerwehr', extern: true })
  })
  it('unbekannte Zugänge: Konto desselben Piloten bleibt erhalten', () => {
    const [k] = leiterKandidaten(piloten, null)
    expect(leiterAusKandidat(k, { pilotId: 'a', userId: 'u9', name: 'x' }).userId).toBe('u9')
    expect(leiterAusKandidat(k, { pilotId: 'b', userId: 'u9', name: 'x' }).userId).toBeUndefined()
  })
})

describe('Einsatzdetails', () => {
  it('leer → undefined, Grenzen und Einsatzart', () => {
    expect(detailsPruefen({ kontakt: '  ', einsatzart: '' })).toBeUndefined()
    expect(detailsPruefen({ einsatzart: 'Brand', kontakt: ' TMO ' })).toEqual({ einsatzart: 'Brand', kontakt: 'TMO' })
    expect(() => detailsPruefen({ einsatzart: 'Party' })).toThrow('Einsatzart')
    expect(() => detailsPruefen({ beschreibung: 'x'.repeat(2001) })).toThrow('zu lang')
    expect(() => detailsPruefen({ alarmZeit: 'gestern' })).toThrow()
  })
})
