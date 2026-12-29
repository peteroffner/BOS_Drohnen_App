import { afterEach, describe, expect, it, vi } from 'vitest'
import { BESCHRIFTUNG_SCHLUESSEL, beschriftungLesen, beschriftungSpeichern } from './beschriftung'

const speicher = new Map<string, string>()
const stub = () =>
  vi.stubGlobal('localStorage', { getItem: (k: string) => speicher.get(k) ?? null, setItem: (k: string, v: string) => void speicher.set(k, v) })

afterEach(() => {
  speicher.clear()
  vi.unstubAllGlobals()
})

describe('Beschriftungen-Einstellung', () => {
  it('Standard ein, gespeichert bleibt', () => {
    stub()
    expect(beschriftungLesen()).toBe(true)
    beschriftungSpeichern(false)
    expect(speicher.get(BESCHRIFTUNG_SCHLUESSEL)).toBe('0')
    expect(beschriftungLesen()).toBe(false)
    beschriftungSpeichern(true)
    expect(beschriftungLesen()).toBe(true)
  })
  it('ungültiger Wert oder gesperrter Speicher → ein', () => {
    stub()
    speicher.set(BESCHRIFTUNG_SCHLUESSEL, 'false')
    expect(beschriftungLesen()).toBe(true)
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('gesperrt')
      },
      setItem: () => {
        throw new Error('gesperrt')
      },
    })
    expect(beschriftungLesen()).toBe(true)
    expect(() => beschriftungSpeichern(false)).not.toThrow()
  })
})
