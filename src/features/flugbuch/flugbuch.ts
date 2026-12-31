import type { Einsatz, EinsatzArt, Geraet, Pilot } from '../../db/types'
import { pilotName } from '../../lib/format'
import { alleFluege, flugBeteiligte, pilotwechselText, type FlugZeile } from '../../lib/stats'
import { einsatzleiterText, einsatzPiloten, rolleName } from '../einsatz/logic/einsatz'
import { startpunktText } from '../karte/startpunkt'

/** Flugbuch v2 – Zeilen werden vollständig aus den Einsätzen abgeleitet. */

export interface FlugbuchZeile extends FlugZeile {
  /** laufende Nummer im Flugbuch (chronologisch, ältester Flug = 1) */
  lfdNr: number
  /** Pilot (bei Pilotwechsel: „A → B“) */
  pilot: string
  /** alle Piloten am Steuer dieses Flugs (Pilot beim Start zuerst) */
  pilotIds: string[]
  /** „10:12 Pilot A → 10:25 Pilot B“, leer ohne Pilotwechsel */
  pilotwechsel: string
  /** Startpunkt: „Bezeichnung · Koordinaten“ */
  startpunkt: string
  geraet: string
  einsatzort: string
  beschreibung: string
  einsatzleiter: string
  bemerkung: string
}

export interface FlugbuchFilter {
  von?: string // yyyy-mm-dd
  bis?: string // yyyy-mm-dd
  pilotId?: string
  geraetId?: string
  art?: EinsatzArt | ''
  suche?: string
}

const lokalesDatum = (iso: string) => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function flugbuchZeilen(einsaetze: Einsatz[], piloten: Pilot[], geraete: Geraet[]): FlugbuchZeile[] {
  const pm = new Map(piloten.map((p) => [p.id, p]))
  const gm = new Map(geraete.map((g) => [g.id, g]))
  const fluege = alleFluege(einsaetze) // neueste zuerst
  const n = fluege.length
  return fluege.map((f, i) => {
    const e = f.einsatz
    const flug = e.fluege.find((x) => x.id === f.flugId)
    const name = (id: string) => {
      const p = pm.get(id)
      return p ? pilotName(p) : rolleName(einsatzPiloten(e).find((r) => r.pilotId === id)) || rolleName(e.rollen.pilot)
    }
    const beteiligte = flug ? flugBeteiligte(flug).map((b) => b.pilotId) : [f.pilotId]
    return {
      ...f,
      lfdNr: n - i,
      pilot: [...new Set(beteiligte.map(name))].join(' → '),
      pilotIds: beteiligte,
      pilotwechsel: flug ? pilotwechselText(flug, name, !!flug.landung) : '',
      startpunkt: startpunktText(flug?.startpunkt),
      geraet: gm.get(f.geraetId)?.name ?? '',
      einsatzort: [e.fluggebiet, e.gemeinde].filter(Boolean).join(', '),
      beschreibung: e.beschreibung || e.grund || '',
      einsatzleiter: einsatzleiterText(e),
      bemerkung: [flug?.nachgetragen ? 'nachgetragen' : '', flug?.bemerkung, e.anmerkungen].filter(Boolean).join(' · '),
    }
  })
}

export function filtereFlugbuch(zeilen: FlugbuchZeile[], f: FlugbuchFilter): FlugbuchZeile[] {
  const q = f.suche?.trim().toLowerCase() ?? ''
  return zeilen.filter((z) => {
    const d = lokalesDatum(z.start)
    if (f.von && d < f.von) return false
    if (f.bis && d > f.bis) return false
    if (f.pilotId && !z.pilotIds.includes(f.pilotId)) return false
    if (f.geraetId && z.geraetId !== f.geraetId) return false
    if (f.art && z.art !== f.art) return false
    if (q && ![z.pilot, z.startpunkt, z.geraet, z.einsatzort, z.beschreibung, z.einsatzleiter, z.bemerkung].some((t) => t.toLowerCase().includes(q))) return false
    return true
  })
}

export function flugbuchSumme(zeilen: FlugbuchZeile[]) {
  return { fluege: zeilen.length, minuten: zeilen.reduce((s, z) => s + z.minuten, 0) }
}
