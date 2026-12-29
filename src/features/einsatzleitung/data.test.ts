import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../db/db'
import { setzeErfassungAktiv } from '../../sync/erfassung'
import type { Einsatz } from '../../db/types'
import {
  auftragErteilen,
  auftragStatus,
  einsatzTrennen,
  einsatzZuordnen,
  einsatzleiterSetzen,
  lageAnlegen,
  lageBeenden,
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
  await Promise.all([db.lagen, db.lage_teams, db.lage_tagebuch, db.auftraege, db.einsaetze].map((t) => t.clear()))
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
