// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../features/auth/kontext'
import type { Mitgliedschaft } from '../features/auth/logik'
import { ModulGuard } from './ModulGuard'

vi.mock('../lib/supabase', () => ({ CLOUD: true, supabase: null }))

afterEach(cleanup)

const m = (entzogen: string[]): Mitgliedschaft => ({ userId: 'u', email: 'a@b.at', orgId: 'o', rolle: 'pilot', pilotId: null, anzeigename: null, entzogen })

function seite(entzogen: string[]) {
  render(
    <AuthContext.Provider value={{ session: null, mitgliedschaft: m(entzogen), passwortRecovery: false, passwortRecoveryBeenden: () => {}, neuLaden: async () => {} }}>
      <MemoryRouter initialEntries={['/karte']}>
        <Routes>
          <Route element={<ModulGuard modul="modul.karte" />}>
            <Route path="karte" element={<p>Kartenseite</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('ModulGuard (Cloud-Modus)', () => {
  it('zeigt die Seite, wenn das Modul frei ist', () => {
    seite(['modul.einsaetze'])
    expect(screen.getByText('Kartenseite')).toBeTruthy()
  })
  it('zeigt „Kein Zugriff“, wenn das Modul entzogen ist', () => {
    seite(['modul.karte'])
    expect(screen.queryByText('Kartenseite')).toBeNull()
    expect(screen.getByText('Modul nicht freigeschaltet')).toBeTruthy()
  })
  it('ältere Zwischenspeicher-Einträge ohne entzogen funktionieren', () => {
    seite(undefined as unknown as string[])
    expect(screen.getByText('Kartenseite')).toBeTruthy()
  })
})
