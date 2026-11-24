import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db, jetzt, neueId } from '../../db/db'
import type { Einsatz } from '../../db/types'
import { NurAnsichtHinweis, PageHeader } from '../../components/ui'
import { useOrg } from '../../lib/useOrg'
import { useDarf, useMitgliedschaft } from '../auth/kontext'
import { EinsatzDatenForm } from './components/EinsatzDatenForm'
import { useEinsaetze, useGeraete, useMaengel, usePiloten } from './data'
import { neuerEinsatz, vorauswahlGeraete } from './logic/einsatz'

interface Vorauswahl {
  orgId: string
  geraetIds: string[]
  payload?: string
}

/** Fluggerät-Vorauswahl (Standardgerät bzw. einziges verfügbares) – direkt aus der DB, damit nichts Veraltetes verwendet wird */
async function ladeVorauswahl(orgId: string): Promise<Vorauswahl> {
  const geraete = await db.geraete.where('orgId').equals(orgId).toArray()
  const verliehen = new Set((await db.ausleihen.where('status').equals('verliehen').toArray()).map((a) => a.geraetId))
  const geraetIds = vorauswahlGeraete(geraete, verliehen)
  return { orgId, geraetIds, payload: geraete.find((g) => g.id === geraetIds[0])?.payload }
}

function startEinsatz(orgId: string, v: Vorauswahl): Einsatz {
  const e = neuerEinsatz(neueId(), orgId, jetzt())
  return { ...e, geraetIds: v.geraetIds, ...(v.payload ? { payload: v.payload } : {}) }
}

export function EinsatzNeuPage() {
  const org = useOrg()
  const orgId = org?.id ?? ''
  const piloten = usePiloten(orgId)
  const geraete = useGeraete(orgId)
  const maengel = useMaengel(orgId)
  const einsaetze = useEinsaetze(orgId)
  const vorauswahl = useLiveQuery(async () => (orgId ? ladeVorauswahl(orgId) : undefined), [orgId])
  const darfAnlegen = useDarf('einsatz.anlegen')

  if (!darfAnlegen)
    return (
      <>
        <PageHeader title="Neuer Einsatz" />
        <NurAnsichtHinweis text="Keine Berechtigung – Einsätze anlegen ist mit deiner Rolle nicht möglich." />
      </>
    )
  if (!org || !piloten || !geraete || !maengel || !einsaetze || vorauswahl?.orgId !== org.id) return null

  return <Formular org={org} piloten={piloten} geraete={geraete} maengel={maengel} einsaetze={einsaetze} vorauswahl={vorauswahl} />
}

type FormularProps = Omit<Parameters<typeof EinsatzDatenForm>[0], 'start' | 'speichernLabel' | 'onSpeichern' | 'onAbbrechen' | 'gesperrt'> & { vorauswahl: Vorauswahl }

function Formular({ vorauswahl, ...p }: FormularProps) {
  const nav = useNavigate()
  const ich = useMitgliedschaft()
  // einmalig beim Öffnen berechnen (Daten sind hier bereits geladen)
  const [start] = useState(() => startEinsatz(p.org.id, vorauswahl))
  return (
    <>
      <PageHeader title="Neuer Einsatz" subtitle="Einsatzdaten laut Checkliste Drohnenflug v9, Seite 1" />
      <EinsatzDatenForm
        {...p}
        start={start}
        speichernLabel="Einsatz anlegen"
        onAbbrechen={() => nav(-1)}
        onSpeichern={async (e) => {
          const t = jetzt()
          // Cloud-Modus: Anleger merken (für „eigene Einsätze“)
          await db.einsaetze.add({ ...e, orgId: p.org.id, status: 'vorbereitung', erstelltAm: t, geaendertAm: t, ...(ich ? { erstelltVon: ich.userId } : {}) })
          nav(`/einsaetze/${e.id}`, { replace: true })
        }}
      />
    </>
  )
}
