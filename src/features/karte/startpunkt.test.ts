import { describe, expect, it } from 'vitest'
import type { Flug } from '../../db/types'
import { normalisiereStartpunkt, startpunktBezeichnungen, startpunktText, vorschlagStartpunkt } from './startpunkt'

const flug = (nr: number, startpunkt?: Flug['startpunkt']): Flug => ({ id: `f${nr}`, nr, pilotId: 'p', geraetId: 'g', start: '2026-11-10T10:00:00Z', zwischencheck: false, startpunkt })

describe('Startpunkt', () => {
  it('Text aus Bezeichnung und Koordinaten', () => {
    expect(startpunktText({ bezeichnung: 'EA 1', position: { lat: 47.1, lng: 13.2 } })).toBe('EA 1 · 47.10000, 13.20000')
    expect(startpunktText({ bezeichnung: ' EA 1 ' })).toBe('EA 1')
    expect(startpunktText({ position: { lat: 47.1, lng: 13.2 } })).toBe('47.10000, 13.20000')
    expect(startpunktText(undefined)).toBe('')
  })

  it('normalisiert: leer -> undefined, Position wird kopiert', () => {
    expect(normalisiereStartpunkt({ bezeichnung: '  ' })).toBeUndefined()
    expect(normalisiereStartpunkt(undefined)).toBeUndefined()
    const pos = { lat: 1, lng: 2, genauigkeit: 5 }
    const n = normalisiereStartpunkt({ position: pos, bezeichnung: ' A ' })
    expect(n).toEqual({ position: { lat: 1, lng: 2, genauigkeit: 5 }, bezeichnung: 'A' })
    expect(n!.position).not.toBe(pos)
  })

  it('Bezeichnungen eindeutig, neueste zuerst', () => {
    const e = { fluege: [flug(1, { bezeichnung: 'EA 1' }), flug(2, { bezeichnung: 'Einsatzleitung' }), flug(3, { bezeichnung: 'ea 1' }), flug(4)] }
    expect(startpunktBezeichnungen(e)).toEqual(['ea 1', 'Einsatzleitung'])
  })

  it('Vorschlag: letzter Flug mit Startpunkt, sonst Einsatzposition', () => {
    const p = { lat: 47, lng: 13 }
    expect(vorschlagStartpunkt({ fluege: [flug(1, { bezeichnung: 'A', position: p }), flug(2)], position: { lat: 1, lng: 1 } })).toEqual({ bezeichnung: 'A', position: p })
    expect(vorschlagStartpunkt({ fluege: [flug(1)], position: p })).toEqual({ position: p })
    expect(vorschlagStartpunkt({ fluege: [], position: undefined })).toBeUndefined()
  })
})
