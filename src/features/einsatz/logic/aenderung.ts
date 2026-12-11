import type { Einsatz, EinsatzAenderung } from '../../../db/types'

/**
 * Administrator-Bearbeitung abgeschlossener Einsätze (Änderungsprotokoll).
 * Spiegel der Server-Regeln in supabase/migrations/20261211000011_einsatz_admin_bearbeiten.sql.
 */

export const MIN_KOMMENTAR_ZEICHEN = 10
/** So lange gilt ein Protokolleintrag auf dem Server als „frisch“ */
export const GUELTIG_STUNDEN = 12

export const kommentarGueltig = (text: string) => text.trim().length >= MIN_KOMMENTAR_ZEICHEN

/** Hinweis zum Pflichtfeld (null = ok) */
export function kommentarFehler(text: string): string | null {
  const n = text.trim().length
  if (n >= MIN_KOMMENTAR_ZEICHEN) return null
  return `Bitte mindestens ${MIN_KOMMENTAR_ZEICHEN} Zeichen eingeben (noch ${MIN_KOMMENTAR_ZEICHEN - n}).`
}

export function neueAenderung(p: { id: string; zeit: string; autor: string; userId?: string; kommentar: string }): EinsatzAenderung {
  const a: EinsatzAenderung = { id: p.id, zeit: p.zeit, autor: p.autor.trim() || 'Unbekannt', kommentar: p.kommentar.trim() }
  if (p.userId) a.userId = p.userId
  return a
}

/** Eintrag anhängen (append-only) */
export function haengeAenderungAn(e: Einsatz, a: EinsatzAenderung): void {
  e.aenderungen = [...(e.aenderungen ?? []), a]
}

/** Ist `neu` eine reine Verlängerung von `alt` (alle alten Einträge unverändert an gleicher Position)? */
export function aenderungenAppendOnly(alt: EinsatzAenderung[] | undefined, neu: EinsatzAenderung[] | undefined): boolean {
  const a = alt ?? []
  const n = neu ?? []
  return n.length >= a.length && a.every((x, i) => JSON.stringify(x) === JSON.stringify(n[i]))
}

/** Gibt es einen frischen, eigenen Eintrag mit gültigem Kommentar? (wie auf dem Server) */
export function hatFrischenEintrag(aenderungen: EinsatzAenderung[] | undefined, userId: string | undefined, jetztMs: number): boolean {
  if (!userId) return false
  return (aenderungen ?? []).some((a) => {
    if (a.userId !== userId || !kommentarGueltig(a.kommentar ?? '')) return false
    const t = Date.parse(a.zeit)
    return Number.isFinite(t) && t >= jetztMs - GUELTIG_STUNDEN * 3600_000 && t <= jetztMs + 3600_000
  })
}

/** Felder, die auch der Administrator an einem abgeschlossenen Einsatz nicht ändern darf */
const GESCHUETZT = ['status', 'abgeschlossenAm', 'unterschriften', 'unterschrift', 'nachtraege', 'aenderungen'] as const

/**
 * Stellt die geschützten Felder (Status, Unterschriften, Abschlusszeit, Nachträge, Änderungsprotokoll)
 * auf den Stand `vorher` zurück. Liefert die Namen der Felder, die zurückgesetzt werden mussten.
 */
export function stelleGeschuetzteFelderWiederHer(vorher: Einsatz, e: Einsatz): string[] {
  const rec = e as unknown as Record<string, unknown>
  const alt = vorher as unknown as Record<string, unknown>
  const zurueck: string[] = []
  for (const k of GESCHUETZT) {
    if (JSON.stringify(rec[k]) === JSON.stringify(alt[k])) continue
    if (alt[k] === undefined) delete rec[k]
    else rec[k] = structuredClone(alt[k])
    zurueck.push(k)
  }
  return zurueck
}
