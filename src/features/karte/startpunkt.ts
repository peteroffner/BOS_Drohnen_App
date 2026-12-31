import type { Einsatz, Flug, Position } from '../../db/types'
import { fmtKoordinaten, istPosition } from './geo'

/** Startpunkt eines Flugs (Position und/oder Bezeichnung) – reine Hilfsfunktionen, ohne Leaflet. */
export type Startpunkt = NonNullable<Flug['startpunkt']>

/** Kurztext: „Einsatzabschnitt 1 · 47.12345, 13.12345“ (fehlende Teile entfallen) */
export function startpunktText(sp?: Startpunkt): string {
  if (!sp) return ''
  const bez = sp.bezeichnung?.trim() ?? ''
  const pos = istPosition(sp.position) ? fmtKoordinaten(sp.position) : ''
  return [bez, pos].filter(Boolean).join(' · ')
}

/** Leerer Startpunkt wird zu `undefined`; Position wird kopiert (keine geteilte Referenz). */
export function normalisiereStartpunkt(sp?: { position?: Position; bezeichnung?: string }): Startpunkt | undefined {
  if (!sp) return undefined
  const bezeichnung = sp.bezeichnung?.trim() || undefined
  const position = istPosition(sp.position)
    ? { lat: sp.position.lat, lng: sp.position.lng, ...(sp.position.genauigkeit != null ? { genauigkeit: sp.position.genauigkeit } : {}) }
    : undefined
  if (!position && !bezeichnung) return undefined
  return { ...(position ? { position } : {}), ...(bezeichnung ? { bezeichnung } : {}) }
}

/** Bisherige Bezeichnungen der Startpunkte im Einsatz (eindeutig, neueste Flüge zuerst) – für Vorschläge. */
export function startpunktBezeichnungen(e: Pick<Einsatz, 'fluege'>): string[] {
  const out: string[] = []
  for (const f of [...e.fluege].sort((a, b) => b.nr - a.nr)) {
    const b = f.startpunkt?.bezeichnung?.trim()
    if (b && !out.some((x) => x.toLowerCase() === b.toLowerCase())) out.push(b)
  }
  return out
}

/** Vorbelegung für einen neuen Flug: Startpunkt des letzten Flugs (mit Startpunkt), sonst die Position des Einsatzes. */
export function vorschlagStartpunkt(e: Pick<Einsatz, 'fluege' | 'position'>): Startpunkt | undefined {
  const letzter = [...e.fluege].sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '') || b.nr - a.nr).find((f) => f.startpunkt && (istPosition(f.startpunkt.position) || f.startpunkt.bezeichnung?.trim()))
  if (letzter) return normalisiereStartpunkt(letzter.startpunkt)
  return istPosition(e.position) ? normalisiereStartpunkt({ position: e.position }) : undefined
}
