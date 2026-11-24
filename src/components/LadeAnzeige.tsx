import { useEffect, useState } from 'react'
import { useSeiteLaedt } from './seitenLaden'

/** erst nach kurzer Verzögerung sichtbar – kein Flackern bei schnellem Laden */
function useVerzoegert(aktiv: boolean, ms: number): boolean {
  const [sichtbar, setSichtbar] = useState(false)
  useEffect(() => {
    if (!aktiv) return
    const t = setTimeout(() => setSichtbar(true), ms)
    return () => {
      clearTimeout(t)
      setSichtbar(false)
    }
  }, [aktiv, ms])
  return aktiv && sichtbar
}

/** Suspense-Fallback für Seiten (statt `null` – sonst wirkt die App „hängend“). */
export function SeiteLaedt() {
  const sichtbar = useVerzoegert(true, 150)
  return (
    <div role="status" aria-live="polite" className="flex min-h-40 items-center justify-center gap-3 text-gray-600" data-testid="seite-laedt">
      {sichtbar && (
        <>
          <span className="h-6 w-6 animate-spin rounded-full border-[3px] border-linie border-t-rot-700" aria-hidden />
          Seite wird geladen …
        </>
      )}
    </div>
  )
}

/**
 * Schmaler Balken am oberen Rand, solange eine angeforderte Seite noch geladen wird.
 * Nötig, weil react-router Seitenwechsel als Transition ausführt: die alte Seite bleibt stehen,
 * der Suspense-Fallback erscheint dabei nicht.
 */
export function LadeBalken() {
  const sichtbar = useVerzoegert(useSeiteLaedt(), 120)
  if (!sichtbar) return null
  return (
    <div role="progressbar" aria-label="Seite wird geladen" className="no-print fixed inset-x-0 top-0 z-[1100] h-1 animate-pulse bg-rot-700" data-testid="lade-balken" />
  )
}
