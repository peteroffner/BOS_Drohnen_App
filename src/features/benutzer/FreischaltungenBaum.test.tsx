// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Rolle } from '../../lib/rechte'
import { FreischaltungenBaum } from './FreischaltungenBaum'

afterEach(cleanup)

function Harness({ rolle, start = [], onListe }: { rolle: Rolle; start?: string[]; onListe?: (l: string[]) => void }) {
  const [e, setE] = useState(start)
  return (
    <FreischaltungenBaum
      rolle={rolle}
      entzogen={e}
      onChange={(l) => {
        setE(l)
        onListe?.(l)
      }}
    />
  )
}

describe('FreischaltungenBaum', () => {
  it('rendert alle Module, Funktionen der Rolle schaltbar, andere ausgegraut mit Hinweis', () => {
    render(<Harness rolle="pilot" />)
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(9)
    expect(screen.getByLabelText('Modul Einsätze')).toBeTruthy()
    expect((screen.getByLabelText('Einsatz anlegen') as HTMLInputElement).disabled).toBe(false)
    const loeschen = screen.getByLabelText('Einsätze endgültig löschen') as HTMLInputElement
    expect(loeschen.disabled).toBe(true)
    expect(loeschen.checked).toBe(false)
    expect(screen.getAllByText('Rolle erlaubt das nicht').length).toBeGreaterThan(0)
  })

  it('Funktion abschalten → Modul teilweise; Modul aus → Funktionen deaktiviert; wieder an', () => {
    let liste: string[] = []
    const { container } = render(<Harness rolle="teamleiter" onListe={(l) => (liste = l)} />)
    const modul = () => container.querySelector('[data-modul="modul.einsaetze"]') as HTMLElement
    fireEvent.click(screen.getByLabelText('Einsatz anlegen'))
    expect(liste).toEqual(['einsatz.anlegen'])
    expect(modul().dataset.zustand).toBe('teilweise')
    expect((screen.getByLabelText('Modul Einsätze') as HTMLInputElement).indeterminate).toBe(true)

    fireEvent.click(screen.getByLabelText('Modul Einsätze')) // teilweise → aus
    expect(liste).toEqual(['modul.einsaetze'])
    expect(modul().dataset.zustand).toBe('aus')
    expect((within(modul()).getByLabelText('Einsatz anlegen') as HTMLInputElement).disabled).toBe(true)

    fireEvent.click(screen.getByLabelText('Modul Einsätze')) // aus → an
    expect(liste).toEqual([])
    expect(modul().dataset.zustand).toBe('an')
  })

  it('Modul ohne Funktionen (Karte) lässt sich ein- und ausschalten', () => {
    let liste: string[] = []
    render(<Harness rolle="leser" onListe={(l) => (liste = l)} />)
    fireEvent.click(screen.getByLabelText('Modul Karte'))
    expect(liste).toEqual(['modul.karte'])
  })
})
