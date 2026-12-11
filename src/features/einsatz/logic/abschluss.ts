import type { Einsatz, Pilot, Rolle, Unterschrift } from '../../../db/types'
import { pilotName } from '../../../lib/format'
import { flugBeteiligte } from '../../../lib/stats'
import { laufenderFlug } from './einsatz'

/**
 * Unterschriften beim Abschluss: jeder Pilot des Einsatzes (verantwortlicher Pilot,
 * weitere Piloten, zusätzlich Piloten aus den Flügen) + Gruppenkommandant.
 */

export interface UnterschriftSlot {
  /** stabiler Schlüssel zum Zuordnen gespeicherter Unterschriften */
  key: string
  rolle: Unterschrift['rolle']
  pilotId?: string
  name: string
  /** Name im Abschluss änderbar (Gruppenkommandant, Pilot ohne Eintrag) */
  nameAenderbar: boolean
}

export const UNTERSCHRIFT_ROLLE_LABEL: Record<Unterschrift['rolle'], string> = {
  pilot: 'Pilot',
  gruppenkommandant: 'Gruppenkommandant',
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

export const GK_KEY = 'gruppenkommandant'

export function unterschriftKey(u: Pick<Unterschrift, 'rolle' | 'pilotId' | 'name'>): string {
  if (u.rolle === 'gruppenkommandant') return GK_KEY
  return u.pilotId ? `pilot:${u.pilotId}` : `pilot:name:${norm(u.name)}`
}

/** Anzeigename einer Rolle: Freitext, sonst Name aus der Pilotenliste */
export function rollenAnzeigeName(r: Rolle | undefined, piloten: Pick<Pilot, 'id' | 'vorname' | 'nachname' | 'dienstgrad'>[]): string {
  if (!r) return ''
  if (r.name?.trim()) return r.name.trim()
  return r.pilotId ? pilotName(piloten.find((p) => p.id === r.pilotId)) : ''
}

type PilotLite = Pick<Pilot, 'id' | 'vorname' | 'nachname' | 'dienstgrad'>
type EinsatzLite = Pick<Einsatz, 'rollen' | 'fluege' | 'unterschriften'>

/** Alle erforderlichen Unterschriften (Reihenfolge: Piloten, dann Gruppenkommandant). */
export function unterschriftSlots(e: EinsatzLite, piloten: PilotLite[]): UnterschriftSlot[] {
  const slots: UnterschriftSlot[] = []
  const ids = new Set<string>()
  const namen = new Set<string>()
  const add = (pilotId: string | undefined, name: string) => {
    name = name.trim()
    if (!pilotId && !name) return
    if (pilotId && ids.has(pilotId)) return
    if (!pilotId && namen.has(norm(name))) return
    if (pilotId) ids.add(pilotId)
    if (name) namen.add(norm(name))
    const key = pilotId ? `pilot:${pilotId}` : `pilot:name:${norm(name)}`
    slots.push({ key, rolle: 'pilot', pilotId, name, nameAenderbar: false })
  }
  for (const r of [e.rollen.pilot, ...(e.rollen.weiterePiloten ?? [])]) if (r) add(r.pilotId, rollenAnzeigeName(r, piloten))
  for (const f of [...e.fluege].sort((a, b) => a.nr - b.nr)) {
    // Pilot beim Start und alle Piloten nach Pilotwechsel
    for (const { pilotId } of flugBeteiligte(f)) {
      if (!pilotId) continue
      const p = piloten.find((x) => x.id === pilotId)
      // Pilot aus der Liste, der bereits als Freitext mit gleichem Namen eingetragen ist, nicht doppelt
      if (!ids.has(pilotId) && p && namen.has(norm(pilotName(p)))) continue
      add(pilotId, p ? pilotName(p) : '')
    }
  }
  if (slots.length === 0) {
    // Kein Pilot eingetragen: ein Pilot-Feld mit frei wählbarem Namen
    const frei = (e.unterschriften ?? []).find((u) => u.rolle === 'pilot' && !u.pilotId)
    slots.push({ key: frei ? unterschriftKey(frei) : 'pilot:name:', rolle: 'pilot', name: frei?.name ?? '', nameAenderbar: true })
  }
  const gk = (e.unterschriften ?? []).find((u) => u.rolle === 'gruppenkommandant')
  slots.push({ key: GK_KEY, rolle: 'gruppenkommandant', name: gk ? gk.name : rollenAnzeigeName(e.rollen.teamleiter, piloten), nameAenderbar: true })
  return slots
}

export function unterschriftFuer(e: Pick<Einsatz, 'unterschriften'>, slot: Pick<UnterschriftSlot, 'key'>): Unterschrift | undefined {
  return (e.unterschriften ?? []).find((u) => unterschriftKey(u) === slot.key)
}

/** Unterschrift (Bild und/oder Name) für einen Slot setzen. dataUrl '' = nur Name gespeichert. */
export function setzeUnterschrift(
  liste: Unterschrift[] | undefined,
  slot: UnterschriftSlot,
  patch: { name?: string; dataUrl?: string },
  zeit: string,
): Unterschrift[] {
  const alt = (liste ?? []).find((u) => unterschriftKey(u) === slot.key)
  const neu: Unterschrift = {
    rolle: slot.rolle,
    ...(slot.pilotId ? { pilotId: slot.pilotId } : {}),
    name: (patch.name ?? alt?.name ?? slot.name).trim(),
    dataUrl: patch.dataUrl ?? alt?.dataUrl ?? '',
    zeit: patch.dataUrl !== undefined ? zeit : (alt?.zeit ?? zeit),
  }
  // Reihenfolge beibehalten (bestehenden Eintrag ersetzen)
  return alt ? (liste ?? []).map((u) => (u === alt ? neu : u)) : [...(liste ?? []), neu]
}

/** Slots ohne Unterschriftsbild */
export function fehlendeUnterschriften(e: EinsatzLite, piloten: PilotLite[]): UnterschriftSlot[] {
  return unterschriftSlots(e, piloten).filter((s) => !unterschriftFuer(e, s)?.dataUrl)
}

/** Unterschriften mit Bild, die keinem aktuellen Slot zugeordnet sind (z. B. Pilot später entfernt). */
export function weitereUnterschriften(e: EinsatzLite, piloten: PilotLite[]): Unterschrift[] {
  const keys = new Set(unterschriftSlots(e, piloten).map((s) => s.key))
  return (e.unterschriften ?? []).filter((u) => u.dataUrl && !keys.has(unterschriftKey(u)))
}

/** Prüfungen für „Einsatz abschließen“ (neue Unterschriften-Regel). Liefert die Hinderungsgründe. */
export function abschlussHindernisseNeu(
  e: Pick<Einsatz, 'status' | 'fluege' | 'rollen' | 'unterschriften'>,
  piloten: PilotLite[],
  ohneFlugBestaetigt: boolean,
): string[] {
  const g: string[] = []
  if (e.status === 'abgeschlossen') g.push('Einsatz ist bereits abgeschlossen')
  if (laufenderFlug(e)) g.push('Es läuft noch ein Flug – zuerst landen')
  if (e.fluege.length === 0 && !ohneFlugBestaetigt) g.push('Kein Flug erfasst – „ohne Flug abschließen“ bestätigen')
  for (const s of fehlendeUnterschriften(e, piloten)) {
    const rolle = UNTERSCHRIFT_ROLLE_LABEL[s.rolle]
    if (!s.name.trim()) g.push(`${rolle}: Name und Unterschrift fehlen`)
    else g.push(`Unterschrift fehlt: ${rolle} ${s.name}`)
  }
  for (const s of unterschriftSlots(e, piloten)) {
    const u = unterschriftFuer(e, s)
    if (u?.dataUrl && s.nameAenderbar && !u.name.trim()) g.push(`${UNTERSCHRIFT_ROLLE_LABEL[s.rolle]}: Name fehlt`)
  }
  return g
}

/** Neue Unterschriften-Felder anzeigen? Nicht bei Einsätzen, die mit der früheren Einzel-Unterschrift abgeschlossen wurden. */
export function zeigeUnterschriftSlots(e: Pick<Einsatz, 'status' | 'unterschrift' | 'unterschriften'>): boolean {
  return !(e.status === 'abgeschlossen' && !e.unterschriften?.length && !!e.unterschrift)
}
