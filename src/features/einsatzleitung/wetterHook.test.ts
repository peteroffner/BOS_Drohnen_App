import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CACHE_MS, TIMEOUT_MS } from './wetter'
import { useWetter, wetterCacheLeeren } from './wetterHook'

const antwort = (wind: number) => ({
  ok: true,
  json: async () => ({
    current: { time: 1_800_000_000, wind_speed_10m: wind, wind_gusts_10m: 5, wind_direction_10m: 0, temperature_2m: 1, precipitation: 0, weather_code: 0 },
  }),
})
const fetchMock = vi.fn()
const vor = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
let sichtbar: DocumentVisibilityState = 'visible'
const sichtbarkeit = (s: DocumentVisibilityState) =>
  act(async () => {
    sichtbar = s
    document.dispatchEvent(new Event('visibilitychange'))
  })

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => sichtbar)
  fetchMock.mockReset().mockResolvedValue(antwort(3))
  sichtbar = 'visible'
  wetterCacheLeeren()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useWetter', () => {
  it('sendet ohne Referrer/Cookies, cacht und aktualisiert nach 10 min nur sichtbar', async () => {
    const { result, rerender } = renderHook(({ lat }) => useWetter({ lat, lng: 13 }), { initialProps: { lat: 47.001 } })
    await vor(0)
    expect(result.current?.wetter?.wind).toBe(3)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ referrerPolicy: 'no-referrer', credentials: 'omit' })

    rerender({ lat: 47.002 }) // gleiche gerundete Koordinate
    await vor(CACHE_MS - 1000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vor(1000)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await sichtbarkeit('hidden')
    await vor(3 * CACHE_MS)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await sichtbarkeit('visible')
    await vor(0)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('behält bei Fehler den letzten Wert; neuer Ort zeigt nie alte Werte', async () => {
    const { result, rerender } = renderHook(({ lat }) => useWetter({ lat, lng: 13 }), { initialProps: { lat: 47 } })
    await vor(0)
    fetchMock.mockRejectedValue(new Error('offline'))
    await vor(CACHE_MS)
    expect(result.current).toMatchObject({ fehler: true, wetter: { wind: 3 } })

    rerender({ lat: 48 })
    expect(result.current).toBeUndefined()
    await vor(0)
    expect(result.current?.fehler).toBe(true)
    expect(result.current?.wetter).toBeUndefined()
  })

  it('bricht nach 8 s ab', async () => {
    fetchMock.mockImplementation((_u, o: RequestInit) => new Promise((_r, nein) => o.signal!.addEventListener('abort', () => nein(new Error('abort')))))
    const { result } = renderHook(() => useWetter({ lat: 47, lng: 13 }))
    await vor(TIMEOUT_MS - 1)
    expect(result.current).toBeUndefined()
    await vor(1)
    expect(result.current?.fehler).toBe(true)
  })
})
