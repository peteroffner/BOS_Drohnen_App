import type { Einsatz, Flug, Pilot } from '../../../db/types'
import { pilotName } from '../../../lib/format'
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
