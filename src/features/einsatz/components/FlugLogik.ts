import type { Einsatz, Flug, Pilot } from '../../../db/types'
import { fromLocalInput, pilotName, toLocalInput } from '../../../lib/format'
import { aktuellerPilotId } from '../../../lib/stats'
import { einsatzPiloten, rolleName } from '../logic/einsatz'

/** Anzeigename eines Piloten des Einsatzes: Pilot-Stammdaten, sonst Name aus den Rollen. */
export function flugPilotName(einsatz: Pick<Einsatz, 'rollen'>, piloten: Pilot[], pilotId?: string): string {
  if (!pilotId) return ''
  const p = piloten.find((x) => x.id === pilotId)
  if (p) return pilotName(p)
  return rolleName(einsatzPiloten(einsatz).find((r) => r.pilotId === pilotId)) || ''
}

/** Piloten des Einsatzes (Pilot + weitere Piloten, nur mit Verwaltungs-Eintrag), die den Flug übernehmen können. */
export function wechselKandidaten(einsatz: Pick<Einsatz, 'rollen'>, flug: Pick<Flug, 'pilotId' | 'pilotWechsel'>): string[] {
  const aktuell = aktuellerPilotId(flug)
  const ids: string[] = []
  for (const r of einsatzPiloten(einsatz)) if (r.pilotId && r.pilotId !== aktuell && !ids.includes(r.pilotId)) ids.push(r.pilotId)
  return ids
}

/** Ein Pilotwechsel im Korrektur-Dialog: `eingabe` ist der Wert des datetime-local-Feldes, `original` die gespeicherte Zeit (mit Sekunden). */
export interface WechselEintrag {
  schluessel: string
  original?: string
  eingabe: string
  pilotId: string
}

/** Zeit des Eintrags als ISO. Unveränderte Eingabe behält die gespeicherten Sekunden. */
export function wechselZeitIso(w: Pick<WechselEintrag, 'original' | 'eingabe'>): string | undefined {
  if (w.original && toLocalInput(w.original) === w.eingabe) return w.original
  const iso = fromLocalInput(w.eingabe)
  return iso && !Number.isNaN(new Date(iso).getTime()) ? iso : undefined
}

/**
 * Prüft die Pilotwechsel eines Flugs. Ergebnis je Eintrag (gleicher Index wie `wechsel`): Fehlertext oder undefined.
 * Die Reihenfolge der Eingabe ist egal – geprüft wird in zeitlicher Reihenfolge.
 */
export function pruefeWechsel(startIso: string | undefined, landIso: string | undefined, startPilotId: string, wechsel: WechselEintrag[]): (string | undefined)[] {
  const zeiten = wechsel.map(wechselZeitIso)
  const fehler: (string | undefined)[] = wechsel.map(() => undefined)
  const reihenfolge = wechsel.map((_, i) => i).sort((a, b) => (zeiten[a] ?? '').localeCompare(zeiten[b] ?? ''))
  let vorher = startPilotId
  let vorherZeit: string | undefined
  for (const i of reihenfolge) {
    const z = zeiten[i]
    const w = wechsel[i]
    if (!z) fehler[i] = 'Uhrzeit fehlt'
    else if (startIso && z < startIso) fehler[i] = 'Der Wechsel liegt vor dem Start des Flugs'
    else if (landIso && z > landIso) fehler[i] = 'Der Wechsel liegt nach der Landung'
    else if (vorherZeit === z) fehler[i] = 'Zwei Wechsel haben dieselbe Uhrzeit'
    else if (!w.pilotId) fehler[i] = 'Bitte einen Piloten wählen'
    else if (w.pilotId === vorher) fehler[i] = 'Der Pilot fliegt bereits – ein Wechsel muss auf einen anderen Piloten erfolgen'
    if (z) vorherZeit = z
    if (w.pilotId && !fehler[i]) vorher = w.pilotId
  }
  return fehler
}

/** Wechsel sortiert (aufsteigend) mit ISO-Zeit; nur gültige Einträge. */
export function sortierteWechsel(wechsel: WechselEintrag[]): { zeit: string; pilotId: string }[] {
  return wechsel
    .map((w) => ({ zeit: wechselZeitIso(w), pilotId: w.pilotId }))
    .filter((w): w is { zeit: string; pilotId: string } => !!w.zeit && !!w.pilotId)
    .sort((a, b) => a.zeit.localeCompare(b.zeit))
}

/**
 * Vorbelegung für einen neuen Wechsel: Zeit in der Mitte zwischen letztem Wechsel/Start und Landung (bzw. „jetzt“),
 * Pilot = nächster Einsatzpilot, der nicht schon davor geflogen ist.
 */
export function vorschlagWechsel(
  startIso: string,
  landIso: string | undefined,
  startPilotId: string,
  wechsel: WechselEintrag[],
  einsatzPilotIds: string[],
  jetztMs: number = Date.now(),
): { zeit: string; pilotId: string } {
  const sortiert = sortierteWechsel(wechsel)
  const basis = new Date(sortiert.length ? sortiert[sortiert.length - 1].zeit : startIso).getTime()
  const ende = landIso ? new Date(landIso).getTime() : Math.max(jetztMs, basis)
  let t = Math.round((basis + ende) / 2 / 60000) * 60000
  if (t <= basis || t >= ende) t = Math.round((basis + ende) / 2)
  const davor = sortiert.length ? sortiert[sortiert.length - 1].pilotId : startPilotId
  const kandidaten = einsatzPilotIds.filter((id) => id !== davor)
  const start = einsatzPilotIds.indexOf(davor)
  // nächster in der Reihenfolge der Einsatzpiloten nach dem bisherigen Piloten
  const naechster = kandidaten.find((id) => einsatzPilotIds.indexOf(id) > start) ?? kandidaten[0] ?? ''
  return { zeit: new Date(t).toISOString(), pilotId: naechster }
}

/** Pilot, der noch nicht in den Einsatzdaten steht, als weiteren Piloten übernehmen (wie beim Flugstart). */
export function uebernehmePilot(e: Pick<Einsatz, 'rollen'>, piloten: Pilot[], pilotId: string): void {
  const p = piloten.find((x) => x.id === pilotId)
  if (p && !einsatzPiloten(e).some((r) => r.pilotId === p.id)) {
    const rolle = { pilotId: p.id, name: pilotName(p) }
    if (!e.rollen.pilot) e.rollen.pilot = rolle
    else e.rollen.weiterePiloten = [...(e.rollen.weiterePiloten ?? []), rolle]
  }
}
