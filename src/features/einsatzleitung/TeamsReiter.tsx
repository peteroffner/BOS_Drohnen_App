import { LogOut, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Select, TextInput } from '../../components/ui'
import type { Einsatz, Lage } from '../../db/types'
import { fmtDatumZeit, fmtZeit } from '../../lib/format'
import { useEinsaetze } from '../einsatz/data'
import { einsatzTrennen, einsatzZuordnen, teamStatusSetzen, useAkteur } from './data'
import { Fehler } from './Fehler'
import { MAX_TEAMNAME, TEAM_STATUS_LABEL, type LageRechte, type LageTeam } from './logik'
import { TEAM_STATUS_FARBE, useAktion } from './ui'

export function TeamsReiter({ lage, teams, rechte }: { lage: Lage; teams: LageTeam[]; rechte: LageRechte }) {
  const wer = useAkteur()
  const { fehler, ausfuehren } = useAktion()
  return (
    <div className="flex flex-col gap-3">
      <Fehler text={fehler} />
      {teams.length === 0 && <p className="text-sm text-gray-600">Noch keine Teams. Ein Team entsteht, indem ein laufender Einsatz dieser Lage zugeordnet wird.</p>}
      {teams.map((t) => (
        <article key={t.einsatzId} className="rounded-lg border border-l-8 border-linie bg-white p-3" style={{ borderLeftColor: TEAM_STATUS_FARBE[t.status]?.hex }}>
          <div className="flex items-start justify-between gap-2">
            <h3 className="min-w-0 break-words font-bold">{t.teamName}</h3>
            <Badge color={TEAM_STATUS_FARBE[t.status]?.badge}>{TEAM_STATUS_LABEL[t.status]}</Badge>
          </div>
          <p className="mt-1 text-sm text-gray-600">
            {[
              t.einsatz?.rollen?.pilot?.name && `Pilot: ${t.einsatz.rollen.pilot.name}`,
              t.flug?.start && `Flug seit ${fmtZeit(t.flug.start)}`,
              t.position?.zeit ? `Position ${fmtZeit(t.position.zeit)}` : 'keine Position',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {t.einsatz && (
              <Link to={`/einsaetze/${t.einsatzId}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-rot-700 underline">
                Einsatz öffnen
              </Link>
            )}
            {rechte.fuehren && t.status !== 'abgemeldet' && (
              <>
                {!rechte.nachbearbeiten && (
                  <select
                    aria-label={`Status von ${t.teamName}`}
                    className="input ml-auto !w-auto min-h-11"
                    value={t.status}
                    onChange={(e) => void ausfuehren(() => teamStatusSetzen(lage.id, t.einsatzId, e.target.value as LageTeam['status'], wer))}
                  >
                    {(Object.keys(TEAM_STATUS_LABEL) as LageTeam['status'][])
                      .filter((s) => s !== 'abgemeldet')
                      .map((s) => (
                        <option key={s} value={s} disabled={!!t.flug && s !== 'fliegt' && s !== 'landet'}>
                          {TEAM_STATUS_LABEL[s]}
                        </option>
                      ))}
                  </select>
                )}
                <Button variant="secondary" className="ml-auto" icon={<LogOut size={18} />} onClick={() => void ausfuehren(() => einsatzTrennen(lage.id, t.einsatzId, wer))}>
                  Abmelden
                </Button>
              </>
            )}
          </div>
        </article>
      ))}
      {rechte.fuehren && !rechte.nachbearbeiten && <TeamZuordnen lage={lage} teams={teams} />}
    </div>
  )
}

const titel = (e: Einsatz) => `${e.fluggebiet || e.grund || 'Einsatz'} (${fmtDatumZeit(e.datum)})`

function TeamZuordnen({ lage, teams }: { lage: Lage; teams: LageTeam[] }) {
  const wer = useAkteur()
  const einsaetze = useEinsaetze(lage.orgId)
  const [einsatzId, setEinsatzId] = useState('')
  const [teamName, setTeamName] = useState('')
  const { fehler, laeuft, ausfuehren } = useAktion()
  const angemeldet = new Set(teams.filter((t) => t.status !== 'abgemeldet').map((t) => t.einsatzId))
  const frei = (einsaetze ?? []).filter((e) => e.status !== 'abgeschlossen' && !angemeldet.has(e.id))
  if (frei.length === 0) return null
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-linie p-3">
      <Select
        label="Laufenden Einsatz als Team zuordnen"
        value={einsatzId}
        placeholder="– Einsatz wählen –"
        onChange={(e) => {
          setEinsatzId(e.target.value)
          setTeamName(frei.find((x) => x.id === e.target.value)?.teamName ?? '')
        }}
        options={frei.map((e) => ({ value: e.id, label: titel(e) }))}
      />
      {einsatzId && <TextInput label="Teamname" value={teamName} maxLength={MAX_TEAMNAME} placeholder="z. B. Hornisse 1" onChange={(e) => setTeamName(e.target.value)} />}
      <Button
        variant="secondary"
        icon={<Plus size={18} />}
        disabled={!einsatzId || laeuft}
        onClick={async () => (await ausfuehren(() => einsatzZuordnen(lage.id, einsatzId, wer, { teamName }))) && setEinsatzId('')}
      >
        Zuordnen
      </Button>
      <Fehler text={fehler} />
    </div>
  )
}
