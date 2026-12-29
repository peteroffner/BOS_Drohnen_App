import { ChevronRight, Plus, Radar } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Badge, Button, Card, Checkbox, EmptyState, Modal, PageHeader, Select, TextInput } from '../../components/ui'
import type { Einsatz, Einsatzleiter, Lage } from '../../db/types'
import { fmtDatumZeit } from '../../lib/format'
import { useOrg } from '../../lib/useOrg'
import { useDarf } from '../auth/kontext'
import { useEinsaetze } from '../einsatz/data'
import { einsatzZuordnen, lageAnlegen, useAkteur, useLagen } from './data'
import { Fehler } from './Fehler'
import { LeiterFeld, useKandidaten } from './LeiterFeld'
import { leiterAusKandidat, MAX_NAME, MAX_TEAMNAME, punktGueltig } from './logik'
import { fehlerText, useAktion } from './ui'

const einsatzTitel = (e: Einsatz) => `${e.fluggebiet || e.grund || 'Einsatz'} (${fmtDatumZeit(e.datum)})`

export function LagenListePage() {
  const org = useOrg()
  const lagen = useLagen(org?.id)
  const darfAnlegen = useDarf('lage.anlegen')
  const [neu, setNeu] = useState(false)
  if (!org || !lagen) return null
  const aktive = lagen.filter((l) => l.status === 'aktiv')
  const beendet = lagen.filter((l) => l.status !== 'aktiv')
  const knopf = darfAnlegen && (
    <Button icon={<Plus size={20} />} onClick={() => setNeu(true)}>
      Neue Lage
    </Button>
  )
  return (
    <>
      <PageHeader title="Einsatzleitung" subtitle="Gemeinsame Lagekarte für die Drohnenteams" actions={knopf} />
      {lagen.length === 0 ? (
        <EmptyState
          icon={<Radar size={36} />}
          title="Noch keine Lage"
          text={darfAnlegen ? 'Legen Sie eine Lage an und ordnen Sie laufende Einsätze als Drohnenteams zu.' : 'Sobald eine Lage angelegt ist, erscheint sie hier.'}
          action={knopf || undefined}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <Liste titel="Aktive Lagen" lagen={aktive} leer="Derzeit keine aktive Lage." />
          {beendet.length > 0 && <Liste titel="Beendete Lagen" lagen={beendet} />}
        </div>
      )}
      {neu && <NeueLage orgId={org.id} onClose={() => setNeu(false)} />}
    </>
  )
}

function Liste({ titel, lagen, leer }: { titel: string; lagen: Lage[]; leer?: string }) {
  return (
    <Card title={titel}>
      {lagen.length === 0 && <p className="text-sm text-gray-600">{leer}</p>}
      <ul className="flex flex-col divide-y divide-linie">
        {lagen.map((l) => (
          <li key={l.id}>
            <Link to={`/einsatzleitung/${l.id}`} className="flex min-h-14 items-center gap-3 py-2 hover:bg-flaeche">
              <span className="min-w-0 flex-1">
                <span className="block break-words font-bold text-dunkel">{l.name}</span>
                <span className="block break-words text-sm text-gray-600">
                  {[l.ort, fmtDatumZeit(l.beginn), `Leitung: ${l.einsatzleiter.name}`].filter(Boolean).join(' · ')}
                </span>
              </span>
              <Badge color={l.status === 'aktiv' ? 'rot' : 'grau'}>{l.status === 'aktiv' ? 'Aktiv' : 'Beendet'}</Badge>
              <ChevronRight size={20} className="shrink-0 text-gray-400" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function NeueLage({ orgId, onClose }: { orgId: string; onClose: () => void }) {
  const nav = useNavigate()
  const wer = useAkteur()
  const kandidaten = useKandidaten()
  const einsaetze = useEinsaetze(orgId)
  const offen = (einsaetze ?? []).filter((e) => e.status !== 'abgeschlossen').sort((a, b) => b.datum.localeCompare(a.datum))
  const [name, setName] = useState('')
  const [ort, setOrt] = useState('')
  const [leiter, setLeiter] = useState<Einsatzleiter>({ name: '' })
  const [einsatzId, setEinsatzId] = useState('')
  const [zuordnen, setZuordnen] = useState(true)
  const [teamName, setTeamName] = useState('')
  const { fehler, laeuft, ausfuehren } = useAktion()
  const einsatz = offen.find((e) => e.id === einsatzId)

  const einsatzWaehlen = (id: string) => {
    setEinsatzId(id)
    const e = offen.find((x) => x.id === id)
    if (!e) return
    setTeamName(e.teamName ?? '')
    if (!ort) setOrt((e.gemeinde || e.fluggebiet || '').slice(0, MAX_NAME))
    const rolle = e.rollen?.teamleiter
    const leiterName = rolle?.name?.trim()
    if (leiterName) {
      const k = kandidaten.liste.find((x) => (rolle?.pilotId ? x.pilotId === rolle.pilotId : x.name === leiterName))
      setLeiter(k ? leiterAusKandidat(k) : { name: leiterName })
    }
  }

  const anlegen = () =>
    ausfuehren(async () => {
      const p = einsatz?.position
      const lage = await lageAnlegen(
        orgId,
        { name, ort, einsatzleiter: leiter, mittelpunkt: p && punktGueltig(p) ? { lat: p.lat, lng: p.lng } : undefined },
        wer,
      )
      // Die Lage steht schon: ein Fehler beim Zuordnen darf keine zweite Lage provozieren
      let hinweis: string | undefined
      if (einsatz && zuordnen)
        await einsatzZuordnen(lage.id, einsatz.id, wer, { teamName }).catch((e) => {
          hinweis = `Die Lage wurde angelegt, der Einsatz aber nicht zugeordnet: ${fehlerText(e)}`
        })
      nav(`/einsatzleitung/${lage.id}`, { state: { hinweis } })
    })

  return (
    <Modal
      open
      onClose={onClose}
      title="Neue Lage"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button disabled={laeuft || !name.trim() || !leiter.name.trim()} onClick={anlegen}>
            Lage anlegen
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {offen.length > 0 && (
          <Select
            label="Laufenden Einsatz übernehmen (optional)"
            value={einsatzId}
            onChange={(e) => einsatzWaehlen(e.target.value)}
            placeholder="– kein Einsatz –"
            options={offen.map((e) => ({ value: e.id, label: einsatzTitel(e) }))}
          />
        )}
        {einsatz && (
          <>
            <Checkbox checked={zuordnen} onChange={setZuordnen} label="Diesen Einsatz gleich als Drohnenteam zuordnen" />
            {zuordnen && <TextInput label="Teamname" value={teamName} maxLength={MAX_TEAMNAME} placeholder="z. B. Hornisse 1" onChange={(e) => setTeamName(e.target.value)} />}
          </>
        )}
        <TextInput label="Name der Lage" value={name} maxLength={MAX_NAME} placeholder="z. B. Vermisstensuche Hochfeld" onChange={(e) => setName(e.target.value)} />
        <TextInput label="Ort" value={ort} maxLength={MAX_NAME} onChange={(e) => setOrt(e.target.value)} />
        <LeiterFeld wert={leiter} onChange={setLeiter} kandidaten={kandidaten} />
        <Fehler text={fehler} />
      </div>
    </Modal>
  )
}
