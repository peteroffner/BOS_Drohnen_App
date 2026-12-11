import type { Einsatz, Geraet, Mangel, Pilot } from '../../../db/types'
import { dauerMinuten } from '../../../lib/calc'
import { pilotName } from '../../../lib/format'
import { flugBeteiligte } from '../../../lib/stats'

export interface LoeschFolgen {
  fluege: number
  minuten: number
  /** je Gerät: Name, Flüge, Minuten */
  geraete: { name: string; fluege: number; minuten: number }[]
  /** je Pilot: Name, Flüge, Minuten */
  piloten: { name: string; fluege: number; minuten: number }[]
  /** je Akku: Bezeichnung, Zyklen */
  akkus: { name: string; zyklen: number }[]
  maengel: number
}

/** Was beim Löschen eines Einsatzes aus Flugstunden, Akkuzyklen und Mängeln wegfällt */
export function loeschFolgen(e: Einsatz, geraete: Geraet[], piloten: Pilot[], maengel: Mangel[]): LoeschFolgen {
  const gelandet = e.fluege.filter((f) => f.landung)
  const add = <K extends string>(m: Map<K, { fluege: number; minuten: number }>, k: K, min: number) => {
    const v = m.get(k) ?? { fluege: 0, minuten: 0 }
    v.fluege++
    v.minuten += min
    m.set(k, v)
  }
  const jeGeraet = new Map<string, { fluege: number; minuten: number }>()
  const jePilot = new Map<string, { fluege: number; minuten: number }>()
  const jeAkku = new Map<string, number>()
  let minuten = 0
  for (const f of gelandet) {
    const min = dauerMinuten(f.start, f.landung)
    minuten += min
    add(jeGeraet, f.geraetId, min)
    for (const b of flugBeteiligte(f)) add(jePilot, b.pilotId, b.minuten)
    if (f.akkuId) jeAkku.set(f.akkuId, (jeAkku.get(f.akkuId) ?? 0) + 1)
  }
  const gName = (id: string) => geraete.find((g) => g.id === id)?.name ?? 'unbekanntes Gerät'
  const akkuName = (id: string) => {
    for (const g of geraete) {
      const a = g.akkus.find((x) => x.id === id)
      if (a) return `${g.name} · Akku Nr. ${a.nummer}`
    }
    return 'unbekannter Akku'
  }
  return {
    fluege: gelandet.length,
    minuten,
    geraete: [...jeGeraet].map(([id, v]) => ({ name: gName(id), ...v })),
    piloten: [...jePilot].map(([id, v]) => ({ name: pilotName(piloten.find((p) => p.id === id)) || 'Pilot (Freitext)', ...v })),
    akkus: [...jeAkku].map(([id, zyklen]) => ({ name: akkuName(id), zyklen })),
    maengel: maengel.filter((m) => m.einsatzId === e.id).length,
  }
}
