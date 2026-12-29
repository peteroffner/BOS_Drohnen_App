/** „Beschriftungen auf der Karte“ – Einstellung je Gerät (localStorage, Standard: ein) */
import { useState } from 'react'

export const BESCHRIFTUNG_SCHLUESSEL = 'bos.lage.beschriftungen'

/** Nur '0' blendet aus; fehlend, unbekannt oder kein Speicher → ein */
export function beschriftungLesen(): boolean {
  try {
    return localStorage.getItem(BESCHRIFTUNG_SCHLUESSEL) !== '0'
  } catch {
    return true
  }
}

export function beschriftungSpeichern(an: boolean): void {
  try {
    localStorage.setItem(BESCHRIFTUNG_SCHLUESSEL, an ? '1' : '0')
  } catch {
    // privater Modus o. Ä.: gilt dann nur bis zum Neuladen
  }
}

export function useBeschriftung(): [boolean, (an: boolean) => void] {
  const [an, setAn] = useState(beschriftungLesen)
  return [
    an,
    (neu) => {
      beschriftungSpeichern(neu)
      setAn(neu)
    },
  ]
}
