import { describe, expect, it } from 'vitest'
import type { Einsatz } from '../../../db/types'
import { abstandsModus, abstandsRegel } from '../../../lib/calc'
import { CHECKLISTE_V9 } from '../../../templates/checkliste_v9'
import { findeItem, funkgeraeteVorschlaege, punktZustand, windyUrl, type Antworten } from './checkliste'
import { einsatzPiloten, geraetAuswaehlbar, neuerEinsatz, rechtsgrundlageText, rollenNamen, vorauswahlGeraete, vorschlagPilotId } from './einsatz'

const item = (id: string) => findeItem(CHECKLISTE_V9, id)!

describe('punktZustand', () => {
  it('offen ohne Antwort', () => {
    expect(punktZustand(item('vf15_gesundheit'), {})).toBe('offen')
    expect(punktZustand(item('v6_risikoanalyse'), {})).toBe('offen')
  })

  it('ok bei Häkchen / Text / Zahl', () => {
    expect(punktZustand(item('vf15_gesundheit'), { vf15_gesundheit: true })).toBe('ok')
    expect(punktZustand(item('v6_risikoanalyse'), { v6_risikoanalyse: 'gering' })).toBe('ok')
    expect(punktZustand(item('v14_hindernis'), { v14_hindernis: 0 })).toBe('ok')
  })

  it('Risikobeurteilung „nein“ ist ein Problem, „ja“ ok', () => {
    expect(punktZustand(item('v5_risikobeurteilung'), { v5_risikobeurteilung: 'nein' })).toBe('problem')
    expect(punktZustand(item('v5_risikobeurteilung'), { v5_risikobeurteilung: 'ja' })).toBe('ok')
  })

  it('Kontrollzone „ja“ ist kein Problem, nur offen bis Freigabe eingetragen', () => {
    const v9 = item('v9_kontrollzone')
    expect(punktZustand(v9, { v9_kontrollzone: 'nein' })).toBe('ok')
    expect(punktZustand(v9, { v9_kontrollzone: 'ja' })).toBe('offen')
    expect(punktZustand(v9, { v9_kontrollzone: 'ja', v9_freigabe: 'Tower' })).toBe('ok')
    expect(punktZustand(item('v11_flugplatz'), { v11_flugplatz: 'ja' })).toBe('ok')
  })

  it('Option mit erzeugtMangel ist ein Problem', () => {
    expect(punktZustand(item('n19_rotoren'), { n19_rotoren: 'tausch' })).toBe('problem')
    expect(punktZustand(item('n19_rotoren'), { n19_rotoren: 'ok' })).toBe('ok')
  })

  it('Gruppe grün, wenn alle Pflicht-Unterpunkte erledigt', () => {
    const n22 = item('n22')
    const a: Antworten = { n22_akku: true }
    expect(punktZustand(n22, {})).toBe('offen')
    expect(punktZustand(n22, a)).toBe('ok')
    expect(punktZustand(item('n22_laden'), a)).toBe('offen')
  })

  it('Mehrfachauswahl 2.8', () => {
    const v8 = item('v8_stellen')
    expect(v8.typ).toBe('mehrfach')
    expect(punktZustand(v8, {})).toBe('offen')
    expect(punktZustand(v8, { v8_stellen: ['einsatzleitung'] })).toBe('ok')
  })
})

describe('Vorlage v9 (angepasst 11/2026)', () => {
  it('alte Items sind nicht mehr enthalten, IDs der Funkgeräte bleiben', () => {
    expect(findeItem(CHECKLISTE_V9, 'v13_namen')).toBeUndefined()
    expect(findeItem(CHECKLISTE_V9, 'v8_flugeinsatzstellen')).toBeUndefined()
    expect(item('v7_tetra1').label).toBe('Funkgerät 1')
    expect(item('n22_laden').pflicht).toBe(false)
    expect(item('vf16_geofencing').einheit).toBe('m')
  })
})

describe('windyUrl', () => {
  it('mit und ohne Position', () => {
    expect(windyUrl({ lat: 48.123456, lng: 16.5 })).toBe('https://www.windy.com/?48.1235,16.5000,11')
    expect(windyUrl()).toBe('https://www.windy.com/')
  })
})

describe('funkgeraeteVorschlaege', () => {
  it('sammelt Namen, häufigste zuerst, ohne Duplikate', () => {
    const r = funkgeraeteVorschlaege([
      { antworten: { v7_tetra1: 'BUS FFWM', v7_tetra2: 'KDO FFWM' } },
      { antworten: { v7_tetra1: 'BUS FFWM ' } },
      { antworten: {} },
    ])
    expect(r).toEqual(['BUS FFWM', 'KDO FFWM'])
  })
})

describe('Piloten & Geräte', () => {
  const e = (rollen: Einsatz['rollen'], fluege: Einsatz['fluege'] = []) => ({ ...neuerEinsatz('e', 'o', '2026-11-24T10:00:00Z'), rollen, fluege })

  it('einsatzPiloten / rollenNamen enthalten weitere Piloten', () => {
    const x = e({ pilot: { pilotId: 'p1', name: 'A' }, weiterePiloten: [{ pilotId: 'p2', name: 'B' }, { name: '' }, { name: 'Extern C' }] })
    expect(einsatzPiloten(x).map((r) => r.name)).toEqual(['A', 'B', 'Extern C'])
    expect(rollenNamen(x)).toContain('B')
  })

  it('vorschlagPilotId: zuletzt geflogen, sonst erster Pilot', () => {
    const r = { pilot: { name: 'Extern' }, weiterePiloten: [{ pilotId: 'p2', name: 'B' }] }
    expect(vorschlagPilotId(e(r))).toBe('p2')
    const f = { id: 'f', nr: 1, pilotId: 'p9', geraetId: 'g', start: 'x', zwischencheck: false }
    expect(vorschlagPilotId(e(r, [f]))).toBe('p9')
  })

  it('vorauswahlGeraete', () => {
    const g = (id: string, extra: object = {}) => ({ id, status: 'einsatzbereit' as const, ...extra })
    expect(vorauswahlGeraete([g('a'), g('b', { standard: true })])).toEqual(['b'])
    expect(vorauswahlGeraete([g('a'), g('b')])).toEqual([])
    expect(vorauswahlGeraete([g('a'), g('b', { status: 'ausser_dienst' })])).toEqual(['a'])
    expect(vorauswahlGeraete([g('a'), g('b', { standard: true })])).toEqual(['b'])
    expect(vorauswahlGeraete([g('a', { status: 'wartung' }), g('b')])).toEqual(['b'])
  })

  it('geraetAuswaehlbar: verliehen bleibt wählbar, Wartung/außer Dienst gesperrt', () => {
    expect(geraetAuswaehlbar({ status: 'einsatzbereit' })).toEqual({ ok: true })
    const v = geraetAuswaehlbar({ status: 'einsatzbereit' }, 'FF Talheim')
    expect(v.ok).toBe(true)
    expect(v.hinweis).toContain('FF Talheim')
    expect(geraetAuswaehlbar({ status: 'wartung' }, 'FF Talheim')).toEqual({ ok: false, grund: 'in Wartung' })
    expect(geraetAuswaehlbar({ status: 'ausser_dienst' })).toEqual({ ok: false, grund: 'außer Dienst' })
  })

  it('neuer Einsatz: OPEN A2, VLOS', () => {
    const x = neuerEinsatz('e', 'o', 'jetzt')
    expect(x).toMatchObject({ rechtsgrundlage: 'open', openUnterkategorie: 'A2', flugart: 'VLOS' })
    expect(rechtsgrundlageText({ rechtsgrundlage: 'bos_flug' })).toBe('BOS-Flug')
  })
})

describe('BOS-Flug', () => {
  it('rechnet Abstände wie Checkliste v9', () => {
    expect(abstandsModus('bos_flug')).toBe('formular')
    expect(abstandsModus('bos_flug', 'A2')).toBe('formular')
    expect(abstandsRegel('formular', 50).titel).toContain('BOS-Flug')
  })
})
