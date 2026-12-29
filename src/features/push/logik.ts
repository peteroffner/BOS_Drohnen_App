/** Reine Logik zu Push und Foto-Löschung (ohne Browser-/Server-Zugriffe, testbar). */

const STUNDE = 3_600_000
const MAX_ALTER = 7 * 24 * STUNDE

/** Passt sowohl auf Zeilen der Tabelle `lage_medien` (data) als auch auf die lokalen Objekte. */
export interface FotoFrist {
  lageId: string
  pfad?: string
  erstelltAm?: string
  loeschenAb?: string
  deleted?: boolean
}

export interface AblaufendeFotos {
  lageId: string
  anzahl: number
  /** frühester Löschzeitpunkt (ISO); der Server löscht bis zu 12 h davor */
  loeschenAb: string
}

/**
 * Fotos, die bald gelöscht werden, je Lage – für den Hinweis-Banner (Ersatz, wo Push nicht geht).
 * Fenster 36 h: so weit im Voraus erinnert auch der Server. Überfällige zählen mit,
 * solange die Datei noch vorhanden ist.
 */
export function fotosLaufenAb(medien: readonly FotoFrist[], jetzt: Date, fensterStunden = 36): AblaufendeFotos[] {
  const grenze = jetzt.getTime() + fensterStunden * STUNDE
  const lagen = new Map<string, { anzahl: number; frueh: number }>()
  for (const m of medien) {
    if (m.deleted || m.pfad === '') continue
    const werte = [Date.parse(m.loeschenAb ?? ''), Date.parse(m.erstelltAm ?? '') + MAX_ALTER].filter(Number.isFinite)
    if (!werte.length) continue
    const ende = Math.min(...werte)
    if (ende > grenze) continue
    const l = lagen.get(m.lageId)
    lagen.set(m.lageId, { anzahl: (l?.anzahl ?? 0) + 1, frueh: Math.min(l?.frueh ?? ende, ende) })
  }
  return [...lagen]
    .sort((a, b) => a[1].frueh - b[1].frueh)
    .map(([lageId, l]) => ({ lageId, anzahl: l.anzahl, loeschenAb: new Date(l.frueh).toISOString() }))
}

/** VAPID-Schlüssel (base64url) in die Form für PushManager.subscribe */
export function schluesselBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/')
  const roh = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='))
  return Uint8Array.from(roh, (c) => c.charCodeAt(0))
}

/** iPhone/iPad (iPadOS meldet sich als Mac mit Touch) */
export function istIos(userAgent: string, touchPunkte: number): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPunkte > 1)
}
