import { useEffect, useState } from 'react'
import type { GeoPunkt } from '../../db/types'
import { CACHE_MS, TIMEOUT_MS, runden, wetterPruefen, wetterUrl, type Wetter } from './wetter'

export interface WetterStand {
  wetter?: Wetter
  /** wann der Wert abgerufen wurde */
  abgerufen?: number
  /** letzter Abruf fehlgeschlagen; `wetter` ist dann ggf. veraltet */
  fehler: boolean
}

/** nur im Speicher, je gerundeter Koordinate */
const cache = new Map<string, { wetter: Wetter; abgerufen: number }>()

export const wetterCacheLeeren = () => cache.clear()

async function laden(p: GeoPunkt, abbruch: AbortSignal): Promise<Wetter> {
  const ac = new AbortController()
  const stoppen = () => ac.abort()
  abbruch.addEventListener('abort', stoppen)
  const timer = setTimeout(stoppen, TIMEOUT_MS)
  try {
    const antwort = await fetch(wetterUrl(p), { signal: ac.signal, referrerPolicy: 'no-referrer', credentials: 'omit' })
    if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`)
    const wetter = wetterPruefen(await antwort.json())
    if (!wetter) throw new Error('Ungültige Antwort')
    return wetter
  } finally {
    clearTimeout(timer)
    abbruch.removeEventListener('abort', stoppen)
  }
}

/** undefined = lädt bzw. noch kein Ort */
export function useWetter(ort: GeoPunkt | undefined): WetterStand | undefined {
  // Primitive Abhängigkeiten: die Teams/Objekte liefern bei jedem Live-Update neue Objekte
  const gerundet = ort && runden(ort)
  const lat = gerundet?.lat
  const lng = gerundet?.lng
  const schluessel = gerundet ? `${lat},${lng}` : undefined
  const [stand, setStand] = useState<WetterStand & { schluessel: string }>()

  useEffect(() => {
    if (lat === undefined || lng === undefined) return
    const key = `${lat},${lng}`
    const ende = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let laeuft = false

    const planen = (ms: number) => {
      clearTimeout(timer)
      timer = setTimeout(() => void aktualisieren(), ms)
    }
    const aktualisieren = async () => {
      if (document.visibilityState !== 'visible' || laeuft) return
      const alt = cache.get(key)
      const alter = alt ? Date.now() - alt.abgerufen : Infinity
      if (alt && alter < CACHE_MS) {
        setStand({ schluessel: key, ...alt, fehler: false })
        return planen(CACHE_MS - alter)
      }
      laeuft = true
      try {
        const neu = { wetter: await laden({ lat, lng }, ende.signal), abgerufen: Date.now() }
        cache.set(key, neu)
        if (!ende.signal.aborted) setStand({ schluessel: key, ...neu, fehler: false })
      } catch {
        if (!ende.signal.aborted) setStand({ schluessel: key, ...cache.get(key), fehler: true })
      } finally {
        laeuft = false
      }
      if (!ende.signal.aborted) planen(CACHE_MS)
    }
    const sichtbar = () => {
      if (document.visibilityState === 'visible') void aktualisieren()
      else clearTimeout(timer)
    }

    document.addEventListener('visibilitychange', sichtbar)
    window.addEventListener('online', sichtbar)
    // erster Abruf auch für eine im Hintergrund geöffnete Seite erst beim Sichtbarwerden
    void aktualisieren()
    return () => {
      ende.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', sichtbar)
      window.removeEventListener('online', sichtbar)
    }
  }, [lat, lng])

  // Werte eines früheren Ortes nie als aktuelle anzeigen
  return stand && stand.schluessel === schluessel ? stand : undefined
}
