/// <reference types="vite-plugin-pwa/react" />
import { RefreshCw, X } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from './ui'

/** wie oft im Hintergrund nach einer neuen Version gesucht wird */
const PRUEF_INTERVALL_MS = 60 * 60 * 1000

/**
 * Service Worker im Modus „prompt“: Eine neue Version wird im Hintergrund geladen, aber erst
 * aktiviert, wenn der Benutzer „Neu laden“ tippt (oder alle Fenster der App geschlossen waren).
 * So wird niemand mitten im Einsatz neu geladen, und die laufende App behält ihre Chunks.
 */
export function UpdateHinweis() {
  const {
    needRefresh: [neu, setNeu],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return
      setInterval(() => {
        if (navigator.onLine && document.visibilityState === 'visible' && !reg.installing) void reg.update().catch(() => {})
      }, PRUEF_INTERVALL_MS)
    },
    onRegisterError(e) {
      console.warn('Service Worker konnte nicht registriert werden', e)
    },
  })

  if (!neu) return null
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="update-hinweis"
      className="no-print fixed inset-x-2 bottom-[calc(env(safe-area-inset-bottom)+4.25rem)] z-[900] flex items-center gap-3 rounded-lg border border-linie bg-white p-3 shadow-lg md:inset-x-auto md:bottom-4 md:right-4 md:w-[26rem]"
    >
      <RefreshCw size={22} className="shrink-0 text-rot-700" aria-hidden />
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-bold text-dunkel">Neue Version verfügbar</div>
        <div className="text-xs text-gray-600">Neu laden, wenn es gerade passt.</div>
      </div>
      <Button onClick={() => void updateServiceWorker(true)}>Neu laden</Button>
      <button type="button" aria-label="Später" title="Später" onClick={() => setNeu(false)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-gray-500 hover:bg-flaeche">
        <X size={20} />
      </button>
    </div>
  )
}
