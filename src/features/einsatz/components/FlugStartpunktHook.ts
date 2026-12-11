import { useState } from 'react'
import type { Einsatz, Position } from '../../../db/types'
import { normalisiereStartpunkt, vorschlagStartpunkt, type Startpunkt } from '../../karte/startpunkt'

/** Zustand des Abschnitts „Startpunkt“ im Flug-Dialog. `vorbelegen`: Startpunkt des letzten Flugs bzw. Einsatzposition. */
export function useStartpunkt(einsatz: Einsatz, flug?: { startpunkt?: Startpunkt }, vorbelegen = true) {
  const start = flug ? flug.startpunkt : vorbelegen ? vorschlagStartpunkt(einsatz) : undefined
  const [position, setPosition] = useState<Position | undefined>(start?.position)
  const [bezeichnung, setBezeichnung] = useState(start?.bezeichnung ?? '')
  return {
    position,
    bezeichnung,
    setPosition,
    setBezeichnung,
    /** zum Speichern in `flug.startpunkt` (leer = undefined) */
    wert: (): Startpunkt | undefined => normalisiereStartpunkt({ position, bezeichnung }),
  }
}
