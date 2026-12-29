import { describe, expect, it } from 'vitest'
import { fotosLaufenAb, istIos, schluesselBytes } from './logik'

const jetzt = new Date('2026-12-29T12:00:00Z')
const h = (n: number) => new Date(jetzt.getTime() + n * 3_600_000).toISOString()

describe('fotosLaufenAb', () => {
  it('gruppiert je Lage und nimmt den frühesten Zeitpunkt', () => {
    expect(
      fotosLaufenAb(
        [
          { lageId: 'b', pfad: 'x', loeschenAb: h(30) },
          { lageId: 'a', pfad: 'x', loeschenAb: h(20) },
          { lageId: 'a', pfad: 'y', loeschenAb: h(5) },
          { lageId: 'a', pfad: 'z', loeschenAb: h(37) },
        ],
        jetzt,
      ),
    ).toEqual([
      { lageId: 'a', anzahl: 2, loeschenAb: h(5) },
      { lageId: 'b', anzahl: 1, loeschenAb: h(30) },
    ])
  })

  it('ignoriert gelöschte, geleerte und Einträge ohne gültige Zeit', () => {
    expect(
      fotosLaufenAb(
        [
          { lageId: 'a', pfad: 'x', loeschenAb: h(1), deleted: true },
          { lageId: 'a', pfad: '', loeschenAb: h(1) },
          { lageId: 'a', pfad: 'x', loeschenAb: 'kaputt' },
          { lageId: 'a', pfad: 'x' },
        ],
        jetzt,
      ),
    ).toEqual([])
  })

  it('höchstens 7 Tage ab Aufnahme, auch wenn loeschenAb später liegt', () => {
    expect(fotosLaufenAb([{ lageId: 'a', erstelltAm: h(-160), loeschenAb: h(1000) }], jetzt)).toEqual([
      { lageId: 'a', anzahl: 1, loeschenAb: h(8) },
    ])
  })
})

describe('Push-Helfer', () => {
  it('dekodiert base64url', () => {
    expect([...schluesselBytes('-_8')]).toEqual([251, 255])
  })
  it('erkennt iPhone und iPad', () => {
    expect(istIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', 5)).toBe(true)
    expect(istIos('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5)).toBe(true)
    expect(istIos('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 0)).toBe(false)
    expect(istIos('Mozilla/5.0 (Linux; Android 15)', 5)).toBe(false)
  })
})
