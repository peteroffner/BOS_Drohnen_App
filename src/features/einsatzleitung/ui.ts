/** Gemeinsame Anzeige-Werte der Einsatzleitung */
import { useEffect, useState } from 'react'
import type { AuftragPrioritaet, AuftragStatus, LageObjektArt, TeamStatus } from '../../db/types'
import { LageFehler, type LageTeam } from './logik'

export type BadgeFarbe = 'grau' | 'rot' | 'gelb' | 'gruen'

export const TEAM_STATUS_FARBE: Record<TeamStatus, { badge: BadgeFarbe; hex: string }> = {
  bereit: { badge: 'gruen', hex: '#1f7a3a' },
  fliegt: { badge: 'rot', hex: '#a81010' },
  landet: { badge: 'gelb', hex: '#8a5a00' },
  akku: { badge: 'gelb', hex: '#8a5a00' },
  pause: { badge: 'grau', hex: '#1d5fa8' },
  abgemeldet: { badge: 'grau', hex: '#6b6b6b' },
}
export const AUFTRAG_STATUS_FARBE: Record<AuftragStatus, BadgeFarbe> = { offen: 'gelb', in_arbeit: 'rot', erledigt: 'gruen', abgebrochen: 'grau' }
export const PRIORITAET_FARBE: Record<AuftragPrioritaet, BadgeFarbe> = { normal: 'grau', hoch: 'gelb', dringend: 'rot' }

/** Flächenfarben der Gebiete */
export const GEBIET_FARBE: Partial<Record<LageObjektArt, string>> = { sperrzone: '#a81010', suchgebiet: '#1d5fa8' }

export const positionText = (p: NonNullable<LageTeam['position']>, fmt: (iso: string) => string): string =>
  `Position ${p.quelle === 'manuell' ? 'manuell gesetzt ' : ''}${fmt(p.zeit)}`

export function fehlerText(e: unknown): string {
  if (e instanceof LageFehler) return e.message
  console.error(e)
  if ((e as { code?: string } | null)?.code === '42501') return 'Keine Berechtigung für diese Aktion.'
  return 'Die Aktion konnte nicht ausgeführt werden.'
}

/** Führt eine Aktion aus und merkt sich die Fehlermeldung */
export function useAktion() {
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  const ausfuehren = async (aktion: () => Promise<unknown>): Promise<boolean> => {
    setFehler('')
    setLaeuft(true)
    try {
      await aktion()
      return true
    } catch (e) {
      setFehler(fehlerText(e))
      return false
    } finally {
      setLaeuft(false)
    }
  }
  return { fehler, laeuft, ausfuehren, setFehler }
}

/** Aktuelle Zeit, alle `ms` neu */
export function useUhr(ms: number): number {
  const [jetzt, setJetzt] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setJetzt(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return jetzt
}

export function dauerText(msec: number): string {
  const s = Math.max(0, Math.floor(msec / 1000))
  const zwei = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(s / 3600)}:${zwei(Math.floor(s / 60) % 60)}:${zwei(s % 60)}`
}
