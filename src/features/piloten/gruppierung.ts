/** Gruppierung der Pilotenliste (reine Logik) samt je Gerät gespeicherter Auswahl. */
import { QUALIFIKATION_LABEL, type Ampel } from '../../lib/stats'
import type { QualifikationTyp } from '../../db/types'
import { gueltigkeit, type PilotZeile } from './logic'

export const GRUPPIERUNG_IDS = ['keine', 'feuerwehr', 'dienstgrad', 'ampel', 'qualifikation', 'aktiv'] as const
export type Gruppierung = (typeof GRUPPIERUNG_IDS)[number]

export const GRUPPIERUNG_LABEL: Record<Gruppierung, string> = {
  keine: 'Keine Gruppierung',
  feuerwehr: 'Feuerwehr',
  dienstgrad: 'Dienstgrad',
  ampel: 'Einsatzstatus (Ampel)',
  qualifikation: 'Qualifikation / Lizenz',
  aktiv: 'Aktiv / inaktiv',
}

export interface PilotGruppe {
  key: string
  name: string
  zeilen: PilotZeile[]
}

export const OHNE_ANGABE = 'ohne Angabe'

/** Nur Gruppierungen, für die es bei den erfassten Piloten Daten gibt. */
export function verfuegbareGruppierungen(zeilen: PilotZeile[]): Gruppierung[] {
  const hat: Record<Gruppierung, boolean> = {
    keine: true,
    feuerwehr: zeilen.some((z) => z.pilot.feuerwehr?.trim()),
    dienstgrad: zeilen.some((z) => z.pilot.dienstgrad?.trim()),
    ampel: zeilen.length > 0,
    qualifikation: zeilen.some((z) => z.pilot.qualifikationen.length > 0),
    aktiv: zeilen.some((z) => !z.pilot.aktiv),
  }
  return GRUPPIERUNG_IDS.filter((id) => hat[id])
}

// Beschriftung wie im AmpelBadge; Reihenfolge: rot zuerst
const AMPEL_GRUPPEN: [Ampel, string][] = [
  ['rot', 'nicht freigegeben'],
  ['gelb', 'eingeschränkt'],
  ['gruen', 'einsatzbereit'],
]

const QUALIFIKATIONEN = Object.keys(QUALIFIKATION_LABEL) as QualifikationTyp[]

/** Zugehörigkeit eines Piloten zu einer Gruppe; `rang` bestimmt die Reihenfolge vor dem Namen. */
interface Wert {
  key: string
  name: string
  rang: number
}

const OHNE: Wert = { key: '', name: OHNE_ANGABE, rang: Number.MAX_SAFE_INTEGER }

const text = (t: string): Wert => ({ key: t.toLocaleLowerCase('de-AT'), name: t, rang: 0 })

function werte(z: PilotZeile, nach: Exclude<Gruppierung, 'keine'>, orgName: string, heute: Date): Wert[] {
  const p = z.pilot
  switch (nach) {
    case 'feuerwehr': // leer = eigene Organisation (wie auf der Pilotenkarte)
      return [text(p.feuerwehr?.trim() || orgName.trim())]
    case 'dienstgrad':
      return [p.dienstgrad?.trim() ? text(p.dienstgrad.trim()) : OHNE]
    case 'ampel': {
      const i = AMPEL_GRUPPEN.findIndex(([a]) => a === z.status.ampel)
      return [{ key: z.status.ampel, name: AMPEL_GRUPPEN[i][1], rang: i }]
    }
    case 'aktiv':
      return [p.aktiv ? { key: 'aktiv', name: 'aktiv', rang: 0 } : { key: 'inaktiv', name: 'inaktiv', rang: 1 }]
    case 'qualifikation': {
      const w = QUALIFIKATIONEN.flatMap((typ, i) => {
        const eigene = p.qualifikationen.filter((q) => q.typ === typ)
        if (!eigene.length) return []
        // wer nur abgelaufene Nachweise hat, darf nicht als Inhaber erscheinen
        const abgelaufen = eigene.every((q) => gueltigkeit(q.gueltigBis, heute) === 'abgelaufen')
        return [
          abgelaufen
            ? { key: `${typ}-abgelaufen`, name: `${QUALIFIKATION_LABEL[typ]} – abgelaufen`, rang: i * 2 + 1 }
            : { key: typ, name: QUALIFIKATION_LABEL[typ], rang: i * 2 },
        ]
      })
      return w.length ? w : [OHNE]
    }
  }
}

/**
 * Teilt die (bereits gefilterten und sortierten) Zeilen in Gruppen; die Reihenfolge innerhalb bleibt.
 * Piloten mit mehreren Werten stehen in jeder passenden Gruppe.
 */
export function gruppiere(zeilen: PilotZeile[], nach: Exclude<Gruppierung, 'keine'>, orgName: string, heute = new Date()): PilotGruppe[] {
  const gruppen = new Map<string, PilotGruppe & { rang: number }>()
  for (const z of zeilen) {
    for (const w of werte(z, nach, orgName, heute)) {
      let g = gruppen.get(w.key)
      if (!g) gruppen.set(w.key, (g = { key: w.key, name: w.name, rang: w.rang, zeilen: [] }))
      g.zeilen.push(z)
    }
  }
  return [...gruppen.values()]
    .sort((a, b) => a.rang - b.rang || a.name.localeCompare(b.name, 'de-AT', { numeric: true }))
    .map(({ key, name, zeilen }) => ({ key, name, zeilen }))
}

// ------------------------------------------------------------ Gespeicherte Auswahl

export const SPEICHER_SCHLUESSEL = 'bos.piloten.gruppierung.v1'

/** Unbekanntes wird verworfen. */
export function leseGruppierung(roh: string | null): Gruppierung {
  return GRUPPIERUNG_IDS.find((id) => id === roh) ?? 'keine'
}

export function ladeGruppierung(): Gruppierung {
  try {
    return leseGruppierung(localStorage.getItem(SPEICHER_SCHLUESSEL))
  } catch {
    return 'keine' // Speicher gesperrt
  }
}

export function speichereGruppierung(g: Gruppierung) {
  try {
    if (g === 'keine') localStorage.removeItem(SPEICHER_SCHLUESSEL)
    else localStorage.setItem(SPEICHER_SCHLUESSEL, g)
  } catch {
    /* Speicher voll oder gesperrt: Auswahl gilt nur bis zum Neuladen */
  }
}
