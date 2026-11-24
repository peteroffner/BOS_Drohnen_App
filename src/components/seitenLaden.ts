/**
 * Laden der Seiten-Chunks (React.lazy) robust machen.
 *
 * Hintergrund (Praxistest „App hängt beim Wechseln“):
 * - Navigationen laufen in react-router 7 als React-Transition. Muss der Chunk der Zielseite erst
 *   geladen werden, bleibt die alte Seite ohne jede Rückmeldung stehen, bis er da ist.
 * - Schlägt der `import()` fehl (z. B. nach einem neuen Deploy sind die alten Chunks am Server weg,
 *   oder Funkloch), gab es keine Error Boundary → React hat den ganzen Baum entfernt → weiße Seite.
 *
 * Deshalb: offene Seiten-Imports zählen (Ladebalken), einmal wiederholen, alle Seiten im Leerlauf
 * vorladen, und bei Chunk-Fehlern einmalig automatisch neu laden (Schleifenschutz).
 */
import { lazy, useSyncExternalStore, type ComponentType, type LazyExoticComponent } from 'react'

// ------------------------------------------------------------------ offene Seiten-Imports

let offen = 0
const hoerer = new Set<() => void>()
const melden = () => hoerer.forEach((h) => h())

function verfolgt<T>(p: Promise<T>): Promise<T> {
  offen++
  melden()
  return p.finally(() => {
    offen--
    melden()
  })
}

/** true, solange eine angeforderte Seite (Chunk) noch geladen wird */
export function useSeiteLaedt(): boolean {
  return useSyncExternalStore(
    (h) => {
      hoerer.add(h)
      return () => hoerer.delete(h)
    },
    () => offen > 0,
    () => false,
  )
}

// ------------------------------------------------------------------ Chunk-Fehler erkennen

/** Fehlermeldungen der Browser, wenn ein dynamischer Import / Chunk nicht geladen werden kann */
const CHUNK_FEHLER = [
  /Failed to fetch dynamically imported module/i, // Chrome
  /error loading dynamically imported module/i, // Firefox
  /Importing a module script failed/i, // Safari
  /Unable to preload CSS/i, // Vite
  /Failed to load module script/i,
  /'text\/html' is not a valid JavaScript MIME type/i,
  /ChunkLoadError|Loading chunk .* failed/i,
]

export function istChunkFehler(e: unknown): boolean {
  if (!e) return false
  const text = `${(e as { name?: string }).name ?? ''} ${(e as { message?: string }).message ?? String(e)}`
  return CHUNK_FEHLER.some((r) => r.test(text))
}

// ------------------------------------------------------------------ einmaliges Neuladen

export const NEULADEN_KEY = 'bos:chunk-neuladen'
/** Innerhalb dieser Spanne nach einem automatischen Neuladen nicht noch einmal automatisch laden */
export const NEULADEN_SPERRE_MS = 60_000

/**
 * Lädt die Seite neu – aber höchstens einmal je NEULADEN_SPERRE_MS (Schutz vor Endlosschleife,
 * falls der Chunk auch nach dem Neuladen fehlt). Liefert false, wenn gesperrt (dann Meldung zeigen).
 */
export function einmaligNeuLaden(jetzt = Date.now(), neuLaden: () => void = () => window.location.reload()): boolean {
  let letztes = 0
  try {
    letztes = Number(sessionStorage.getItem(NEULADEN_KEY) || 0)
  } catch {
    /* sessionStorage nicht verfügbar (privater Modus) */
  }
  if (letztes && jetzt - letztes < NEULADEN_SPERRE_MS) return false
  try {
    sessionStorage.setItem(NEULADEN_KEY, String(jetzt))
  } catch {
    // ohne Speicher kein Schleifenschutz möglich → lieber nicht automatisch neu laden
    return false
  }
  neuLaden()
  return true
}

/**
 * `vite:preloadError` (Vite meldet einen fehlgeschlagenen Chunk-/CSS-Preload): einmalig neu laden.
 * Ist das gesperrt, läuft der Fehler normal weiter bis zur Error Boundary (Meldung mit „Neu laden“).
 */
export function preloadFehlerBehandeln(ev: Event & { payload?: unknown }): void {
  console.warn('Chunk konnte nicht geladen werden', ev.payload)
  // Nur Vorladen im Hintergrund betroffen (niemand wartet auf die Seite): nicht mitten in der Arbeit neu laden.
  // Das geschieht erst, wenn die Seite tatsächlich aufgerufen wird.
  if (vorladenAktiv && offen === 0) return
  if (einmaligNeuLaden()) ev.preventDefault()
}

// ------------------------------------------------------------------ Seiten

const vorlader: (() => Promise<unknown>)[] = []
const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Wie `React.lazy(() => import(...).then(m => ({ default: m[name] })))`, zusätzlich:
 * Ladezustand für den Ladebalken, eine Wiederholung nach 800 ms (Funkloch), Vorladen.
 */
export function lazySeite<M, K extends keyof M>(fabrik: () => Promise<M>, name: K, versuche = 2): LazyExoticComponent<ComponentType> {
  let laden: Promise<M> | undefined
  const holen = (): Promise<M> =>
    (laden ??= (async () => {
      for (let i = 1; ; i++) {
        try {
          return await fabrik()
        } catch (e) {
          if (i >= versuche) throw e
          await warte(800)
        }
      }
    })().catch((e) => {
      laden = undefined // nächster Versuch (z. B. Vorladen später) darf neu laden
      throw e
    }))
  vorlader.push(holen)
  return lazy(() => verfolgt(holen()).then((m) => ({ default: m[name] as ComponentType })))
}

let vorgeladen = false
let vorladenAktiv = false
/**
 * Alle Seiten-Chunks im Leerlauf laden. Danach braucht ein Seitenwechsel kein Netz mehr – und eine
 * geöffnete App ist auch nach einem neuen Deploy (alte Chunks am Server gelöscht) voll bedienbar.
 */
export function seitenVorladen(): void {
  if (vorgeladen) return
  vorgeladen = true
  const los = async () => {
    vorladenAktiv = true
    try {
      for (const v of vorlader) {
        // Fehler (z. B. veraltete App nach neuem Deploy) zeigt erst die Seite selbst – dann nicht weiter vorladen
        if (!(await v().then(() => true, () => false))) break
      }
    } finally {
      vorladenAktiv = false
    }
  }
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
  if (w.requestIdleCallback) w.requestIdleCallback(() => void los(), { timeout: 4000 })
  else setTimeout(() => void los(), 1500)
}

/** Nur für Tests */
export const __test = {
  reset() {
    vorlader.length = 0
    vorgeladen = false
    vorladenAktiv = false
    offen = 0
  },
  offen: () => offen,
}
