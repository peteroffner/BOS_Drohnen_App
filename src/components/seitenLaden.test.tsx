import { act, render, screen } from '@testing-library/react'
import { Suspense } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SeitenFehlerGrenze } from './SeitenFehlerGrenze'
import { __test, einmaligNeuLaden, istChunkFehler, lazySeite, NEULADEN_KEY, NEULADEN_SPERRE_MS, preloadFehlerBehandeln } from './seitenLaden'

beforeEach(() => {
  sessionStorage.clear()
  __test.reset()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Chunk-Fehler', () => {
  it('erkennt die Meldungen von Chrome, Firefox, Safari und Vite', () => {
    expect(istChunkFehler(new TypeError('Failed to fetch dynamically imported module: https://x/assets/A-123.js'))).toBe(true)
    expect(istChunkFehler(new TypeError('error loading dynamically imported module'))).toBe(true)
    expect(istChunkFehler(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(istChunkFehler(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true)
    expect(istChunkFehler(new Error('Cannot read properties of undefined'))).toBe(false)
    expect(istChunkFehler(undefined)).toBe(false)
  })

  it('lädt höchstens einmal je Sperrzeit automatisch neu (Schleifenschutz)', () => {
    const reload = vi.fn()
    expect(einmaligNeuLaden(1_000_000, reload)).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem(NEULADEN_KEY)).toBe('1000000')
    expect(einmaligNeuLaden(1_000_000 + 5_000, reload)).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(einmaligNeuLaden(1_000_000 + NEULADEN_SPERRE_MS + 1, reload)).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('vite:preloadError: unterdrückt den Fehler nur, wenn neu geladen wird', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    sessionStorage.setItem(NEULADEN_KEY, String(Date.now())) // gerade erst neu geladen → gesperrt
    const ev = new Event('vite:preloadError', { cancelable: true })
    preloadFehlerBehandeln(ev)
    expect(ev.defaultPrevented).toBe(false)
  })
})

describe('lazySeite', () => {
  it('wiederholt einen fehlgeschlagenen Import einmal und zählt offene Ladevorgänge', async () => {
    vi.useFakeTimers()
    let aufrufe = 0
    const Seite = lazySeite(async () => {
      aufrufe++
      if (aufrufe === 1) throw new TypeError('Failed to fetch dynamically imported module')
      return { Test: () => <h1>Geladen</h1> }
    }, 'Test')
    render(
      <Suspense fallback={<p>lädt</p>}>
        <Seite />
      </Suspense>,
    )
    expect(screen.getByText('lädt')).toBeTruthy()
    expect(__test.offen()).toBe(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    vi.useRealTimers()
    expect(await screen.findByText('Geladen')).toBeTruthy()
    expect(aufrufe).toBe(2)
    expect(__test.offen()).toBe(0)
  })

  it('dauerhaft fehlender Chunk: Error Boundary zeigt Meldung mit „Neu laden“ statt weißer Seite', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    sessionStorage.setItem(NEULADEN_KEY, String(Date.now())) // automatisches Neuladen gesperrt
    const Seite = lazySeite(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/Alt-abc.js')), 'X', 1)
    render(
      <SeitenFehlerGrenze>
        <Suspense fallback={null}>
          <Seite />
        </Suspense>
      </SeitenFehlerGrenze>,
    )
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('Seite konnte nicht geladen werden')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Neu laden' })).toBeTruthy()
  })

  it('Error Boundary setzt sich bei Seitenwechsel (resetKey) zurück', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Kaputt = () => {
      throw new Error('Bug')
    }
    const { rerender } = render(
      <SeitenFehlerGrenze resetKey="/a">
        <Kaputt />
      </SeitenFehlerGrenze>,
    )
    expect(screen.getByText('Hier ist ein Fehler aufgetreten')).toBeTruthy()
    rerender(
      <SeitenFehlerGrenze resetKey="/b">
        <p>Andere Seite</p>
      </SeitenFehlerGrenze>,
    )
    expect(screen.getByText('Andere Seite')).toBeTruthy()
  })
})
