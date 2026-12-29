import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../db/db'
import { setzeErfassungAktiv } from '../../sync/erfassung'
import type { Einsatz } from '../../db/types'
import {
  auftragAendern,
  auftragErteilen,
  auftragStatus,
  einsatzTrennen,
  einsatzZuordnen,
  externesTeamSpeichern,
  positionSenden,
  positionSetzen,
  einsatzleiterSetzen,
  lageAnlegen,
  lageBearbeiten,
  lageBeenden,
  lageLoeschen,
  objektSpeichern,
  lageTeams,
  tagebuchEintrag,
  teamStatusSetzen,
  type Akteur,
} from './data'

const sync = vi.hoisted(() => ({ syncJetzt: vi.fn(async () => {}) }))
vi.mock('../../sync', () => sync)

const wer: Akteur = { userId: 'u1', name: 'Max', rolle: 'teamleiter' }
const leser: Akteur = { userId: 'u2', name: 'Gast', rolle: 'leser' }

afterEach(async () => {
  await Promise.all([db.lagen, db.lage_teams, db.lage_tagebuch, db.lage_objekte, db.lage_medien, db.auftraege, db.einsaetze].map((t) => t.clear()))
})

const neueLage = () => lageAnlegen('org', { name: 'Suche', einsatzleiter: { name: 'EL' } }, wer)
const einsatz = () =>
  db.einsaetze.add({ id: 'e1', orgId: 'org', status: 'laufend', geraetIds: [], fluege: [], rollen: {} } as unknown as Einsatz)

describe('Aktionen', () => {
  it('Zuordnen, Status, Auftrag schreiben Tagebuch', async () => {
    const l = await neueLage()
    await einsatz()
    await einsatzZuordnen(l.id, 'e1', wer, { teamName: 'Hornisse 1' })
    expect((await db.einsaetze.get('e1'))?.lageId).toBe(l.id)
    await teamStatusSetzen(l.id, 'e1', 'pause', wer)
    await teamStatusSetzen(l.id, 'e1', 'pause', wer) // unverändert: kein zweiter Eintrag
    const a = await auftragErteilen(l.id, { einsatzId: 'e1', art: 'suche', prioritaet: 'hoch' }, wer)
    await auftragStatus(a.id, 'in_arbeit', wer)
    expect((await db.auftraege.get(a.id))?.statusVerlauf).toMatchObject([{ status: 'in_arbeit', userId: 'u1' }])
    const arten = (await db.lage_tagebuch.toArray()).map((t) => t.art).sort()
    expect(arten).toEqual(['auftrag', 'auftrag', 'status', 'system', 'system'])
  })
  it('ohne Einsatz-Schreibrecht: nur lage_teams, Trennen meldet ab', async () => {
    const l = await neueLage()
    await einsatz()
    await einsatzZuordnen(l.id, 'e1', leser)
    expect((await db.einsaetze.get('e1'))?.lageId).toBeUndefined()
    expect(await lageTeams(l.id)).toHaveLength(1)
    await einsatzTrennen(l.id, 'e1', leser)
    expect((await lageTeams(l.id))[0].status).toBe('abgemeldet')
  })
  it('beendete Lage nimmt nichts mehr an', async () => {
    const l = await neueLage()
    await lageBeenden(l.id, wer)
    await expect(tagebuchEintrag(l.id, 'x', wer)).rejects.toThrow('beendet')
  })
})

describe('Nachbearbeiten und Löschen', () => {
  const admin: Akteur = { userId: 'a', name: 'Chefin', rolle: 'admin' }
  const punkt = { typ: 'punkt' as const, lat: 47, lng: 15 }

  it('beendete Lage: nur Admin, jede Änderung als „Nachbearbeitung durch …“ (system)', async () => {
    const l = await neueLage()
    const o = await objektSpeichern({ lageId: l.id, art: 'poi', name: 'P', geometrie: punkt, mediumIds: ['m'] }, wer)
    const a = await auftragErteilen(l.id, { art: 'suche', prioritaet: 'normal' }, wer)
    await lageBeenden(l.id, wer)
    await expect(lageBearbeiten(l.id, { name: 'X' }, wer)).rejects.toThrow('beendet')
    await db.lage_tagebuch.clear()

    await lageBearbeiten(l.id, { name: 'Neu', details: { einsatzart: 'Brand' } }, admin)
    await objektSpeichern({ id: o.id, lageId: l.id, art: 'befund', name: 'B', geometrie: punkt }, admin)
    await auftragAendern(a.id, { art: 'erkundung', prioritaet: 'hoch' }, admin)
    await auftragStatus(a.id, 'erledigt', admin)

    expect(await db.lagen.get(l.id)).toMatchObject({ name: 'Neu', status: 'beendet', details: { einsatzart: 'Brand' } })
    expect((await db.lage_objekte.get(o.id))?.mediumIds).toEqual(['m'])
    const tb = await db.lage_tagebuch.toArray()
    expect(tb).toHaveLength(4)
    expect(tb.every((t) => t.art === 'system' && t.text.startsWith('Nachbearbeitung durch Chefin: '))).toBe(true)
  })

  it('eigener Pilot bekommt den Zugang auch ohne Abfrage (offline)', async () => {
    const l = await lageAnlegen('org', { name: 'x', einsatzleiter: { pilotId: 'p1', name: 'Ich' } }, { ...admin, pilotId: 'p1' })
    expect(l.einsatzleiter.userId).toBe('a')
  })

  it('ändern eines entfernten Objekts legt es nicht neu an', async () => {
    const l = await neueLage()
    await expect(objektSpeichern({ id: 'weg', lageId: l.id, art: 'poi', name: 'P', geometrie: punkt }, wer)).rejects.toThrow('entfernt')
  })

  it('Löschen nur Admin; Einsatz bleibt unverändert', async () => {
    const l = await neueLage()
    await einsatz()
    await einsatzZuordnen(l.id, 'e1', wer)
    await expect(lageLoeschen(l.id, wer)).rejects.toThrow('Administrator')
    await lageLoeschen(l.id, admin)
    expect(await db.lagen.get(l.id)).toBeUndefined()
    expect((await db.einsaetze.get('e1'))?.lageId).toBe(l.id)
  })
})

describe('Übergabe der Einsatzleitung', () => {
  const offen = async () => (await db.outbox.toArray()).map((e) => e.tabelle).sort()
  afterEach(async () => {
    setzeErfassungAktiv(false)
    sync.syncJetzt.mockReset()
    await db.outbox.clear()
  })

  it('Gast: erst alles senden (Tagebuch vor dem Lagewechsel), dann die Leitung ändern', async () => {
    const l = await lageAnlegen('org', { name: 'x', einsatzleiter: { userId: 'u2', name: 'Gast' } }, wer)
    setzeErfassungAktiv(true)
    await tagebuchEintrag(l.id, 'noch offen', leser)
    const gesendet: { tabellen: string[]; leiter?: string }[] = []
    sync.syncJetzt.mockImplementation(async () => {
      gesendet.push({ tabellen: await offen(), leiter: (await db.lagen.get(l.id))?.einsatzleiter.userId })
      await db.outbox.clear()
    })
    await einsatzleiterSetzen(l.id, { userId: 'u3', name: 'Neu' }, leser)
    expect(gesendet).toEqual([
      { tabellen: ['lage_tagebuch'], leiter: 'u2' },
      { tabellen: ['lage_tagebuch'], leiter: 'u2' },
      { tabellen: ['lagen'], leiter: 'u3' },
    ])
  })

  it('Gast ohne erfolgreiche Übertragung: keine Übergabe', async () => {
    const l = await lageAnlegen('org', { name: 'x', einsatzleiter: { userId: 'u2', name: 'Gast' } }, wer)
    setzeErfassungAktiv(true)
    await tagebuchEintrag(l.id, 'noch offen', leser)
    await expect(einsatzleiterSetzen(l.id, { userId: 'u3', name: 'Neu' }, leser)).rejects.toThrow('übertragen')
    expect((await db.lagen.get(l.id))?.einsatzleiter.userId).toBe('u2')
  })
})

describe('Externe Teams und Teamposition', () => {
  const angaben = { teamName: ' RK 1 ', organisation: 'Rotes Kreuz', drohne: 'M30T', pilot: 'A. B.', kontakt: 'Florian 1' }

  it('anlegen, Auftrag, Status, Position, abmelden – ohne Einsatz und Flugbuch', async () => {
    const l = await neueLage()
    const id = await externesTeamSpeichern(l.id, angaben, wer)
    expect(id.startsWith(`${l.id}_ext_`)).toBe(true)
    await auftragErteilen(l.id, { einsatzId: id, art: 'suche', prioritaet: 'normal' }, wer)
    await teamStatusSetzen(l.id, id, 'fliegt', wer)
    await positionSetzen(l.id, id, { lat: 47, lng: 15 }, wer)
    const [t] = await lageTeams(l.id)
    expect(t).toMatchObject({ einsatzId: id, teamName: 'RK 1', status: 'fliegt', extern: { organisation: 'Rotes Kreuz', kontakt: 'Florian 1' }, position: { lat: 47, quelle: 'manuell' } })
    expect((await db.lage_teams.get(id))?.einsatzId).toBeUndefined()
    expect(await db.einsaetze.count()).toBe(0)
    await externesTeamSpeichern(l.id, { ...angaben, id, teamName: 'RK Nord' }, wer)
    await einsatzTrennen(l.id, id, wer)
    expect(await lageTeams(l.id)).toMatchObject([{ teamName: 'RK Nord', status: 'abgemeldet' }])
    const texte = (await db.lage_tagebuch.toArray()).map((e) => e.text)
    expect(texte).toContain('Externes Team RK 1 hinzugefügt')
    expect(texte).toContain('Position von RK 1 manuell gesetzt durch Max')
  })
  it('nur Einsatzleitung; Längen', async () => {
    const l = await neueLage()
    const pilot: Akteur = { userId: 'u3', name: 'P', rolle: 'pilot' }
    await expect(externesTeamSpeichern(l.id, angaben, pilot)).rejects.toThrow('Einsatzleitung')
    await expect(externesTeamSpeichern(l.id, { ...angaben, kontakt: 'x'.repeat(201) }, wer)).rejects.toThrow('zu lang')
    const id = await externesTeamSpeichern(l.id, angaben, wer)
    await expect(teamStatusSetzen(l.id, id, 'pause', pilot)).rejects.toThrow('Einsatzleitung')
    await expect(positionSetzen(l.id, id, { lat: 47, lng: 15 }, pilot)).rejects.toThrow('nicht ändern')
  })
  it('Pilot: nur die Position des eigenen Teams; GPS ohne Tagebuch', async () => {
    const l = await neueLage()
    await einsatz()
    await einsatzZuordnen(l.id, 'e1', wer)
    const pilot: Akteur = { userId: 'u3', name: 'P', rolle: 'pilot', pilotId: 'p3' }
    await expect(positionSetzen(l.id, 'e1', { lat: 47, lng: 15 }, pilot)).rejects.toThrow('nicht ändern')
    await db.einsaetze.update('e1', { rollen: { pilot: { pilotId: 'p3', name: 'P' } } })
    await positionSetzen(l.id, 'e1', { lat: 47, lng: 15 }, pilot)
    expect((await lageTeams(l.id))[0].position?.quelle).toBe('manuell')
    const vorher = await db.lage_tagebuch.count()
    await positionSenden(l.id, 'e1', { lat: 47.1, lng: 15 }, pilot)
    expect((await lageTeams(l.id))[0].position?.quelle).toBe('gps')
    expect(await db.lage_tagebuch.count()).toBe(vorher)
  })
})
