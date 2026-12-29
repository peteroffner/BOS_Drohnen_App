/** Abschnitt auf der Einsatzseite: Einsatz als Drohnenteam einer Lage zuordnen */
import { useLiveQuery } from 'dexie-react-hooks'
import { Radar } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, Select, TextInput } from '../../components/ui'
import { db } from '../../db/db'
import type { Einsatz } from '../../db/types'
import { useEinsatzRechte, useModulErlaubt } from '../auth/kontext'
import { einsatzZuordnen, useAkteur, useLagen } from './data'
import { Fehler } from './Fehler'
import { lageRechte, MAX_TEAMNAME } from './logik'
import { useAktion } from './ui'

export function EinsatzLageAbschnitt({ einsatz }: { einsatz: Einsatz }) {
  const erlaubt = useModulErlaubt('modul.einsatzleitung')
  const wer = useAkteur()
  const einsatzRechte = useEinsatzRechte(einsatz)
  const lagen = useLagen(einsatz.orgId)
  const meldungen = useLiveQuery(() => db.lage_teams.where('einsatzId').equals(einsatz.id).toArray(), [einsatz.id])
  const [lageId, setLageId] = useState('')
  const [teamName, setTeamName] = useState(einsatz.teamName ?? '')
  const { fehler, laeuft, ausfuehren } = useAktion()
  if (!erlaubt || !lagen || !meldungen) return null

  const geloescht = !!einsatz.lageId && !lagen.some((l) => l.id === einsatz.lageId) && (
    <p className="mb-3 flex items-center gap-2 rounded-lg border border-linie bg-white px-3 py-2 text-sm text-gray-600" data-testid="einsatz-lage-geloescht">
      <Radar size={20} /> Lage gelöscht
    </p>
  )
  if (einsatz.status === 'abgeschlossen') return geloescht || null

  const aktive = lagen.filter((l) => l.status === 'aktiv')
  // Abmeldung in lage_teams gilt nur, wenn der Einsatz nicht selbst noch auf die Lage zeigt
  const aktuell = aktive.find((l) => einsatz.lageId === l.id || meldungen.some((m) => m.lageId === l.id && m.status !== 'abgemeldet'))
  if (aktuell) {
    return (
      <p className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-linie bg-white px-3 py-1" data-testid="einsatz-lage">
        <Radar size={20} className="text-rot-700" />
        <span className="min-w-0 break-words">
          Team in Lage <strong>{aktuell.name}</strong>
        </span>
        <Link to={`/einsatzleitung/${aktuell.id}`} className="ml-auto inline-flex min-h-11 items-center font-semibold text-rot-700 underline">
          öffnen
        </Link>
      </p>
    )
  }
  const moeglich = aktive.filter((l) => {
    const r = lageRechte(l, wer)
    return r.fuehren || (r.melden && einsatzRechte.bearbeiten)
  })
  if (moeglich.length === 0) return geloescht || null
  const ziel = moeglich.find((l) => l.id === lageId) ?? moeglich[0]
  return (
    <>
      {geloescht}
      <Card title="Einsatzleitung" className="mb-3">
        <div className="flex flex-wrap items-end gap-3">
          <Select className="min-w-48 flex-1" label="Lage" value={ziel.id} onChange={(e) => setLageId(e.target.value)} options={moeglich.map((l) => ({ value: l.id, label: l.name }))} />
          <TextInput className="min-w-40 flex-1" label="Teamname" value={teamName} maxLength={MAX_TEAMNAME} placeholder="z. B. Hornisse 1" onChange={(e) => setTeamName(e.target.value)} />
          <Button variant="secondary" disabled={laeuft} onClick={() => void ausfuehren(() => einsatzZuordnen(ziel.id, einsatz.id, wer, { teamName }))}>
            Einer Lage zuordnen
          </Button>
        </div>
        <Fehler text={fehler} />
      </Card>
    </>
  )
}
