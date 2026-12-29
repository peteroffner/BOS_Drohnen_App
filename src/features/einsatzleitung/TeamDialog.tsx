/** Team-Popup: Angaben zum Team und Position von Hand ändern (Koordinaten oder auf der Karte) */
import { Move } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, Modal } from '../../components/ui'
import type { GeoPunkt } from '../../db/types'
import { fmtZeit } from '../../lib/format'
import { positionSetzen, useAkteur } from './data'
import { Fehler } from './Fehler'
import { fmtKoordinaten, koordinatenParsen } from './koordinaten'
import { KoordinatenEingabe } from './KoordinatenEingabe'
import { PunktVorschau } from './LageKarte'
import { TEAM_STATUS_LABEL, type LageTeam } from './logik'
import { positionText, TEAM_STATUS_FARBE, useAktion } from './ui'

export const AUTO_HINWEIS = 'Hat das Team „Position automatisch senden“ eingeschaltet, überschreibt die nächste Meldung diese Position.'

export function TeamDialog({
  lageId,
  team,
  darfPosition,
  onKarte,
  onGespeichert,
  onClose,
}: {
  lageId: string
  team: LageTeam
  darfPosition: boolean
  /** Position durch Ziehen auf der Karte ändern */
  onKarte: () => void
  onGespeichert: (p: GeoPunkt) => void
  onClose: () => void
}) {
  const wer = useAkteur()
  const { fehler, laeuft, ausfuehren } = useAktion()
  const [vorbelegt] = useState(() => (team.position ? fmtKoordinaten(team.position) : ''))
  const [koordinaten, setKoordinaten] = useState(vorbelegt)
  const geaendert = koordinaten !== vorbelegt
  const eingegeben = geaendert ? koordinatenParsen(koordinaten).punkt : undefined
  const speichern = async () => {
    if (!eingegeben) return
    if (!(await ausfuehren(() => positionSetzen(lageId, team.einsatzId, eingegeben, wer)))) return
    onGespeichert(eingegeben)
    onClose()
  }
  const x = team.extern

  return (
    <Modal
      open
      onClose={onClose}
      title={<span className="break-words">{team.teamName}</span>}
      footer={
        darfPosition ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Abbrechen
            </Button>
            <Button disabled={laeuft || !eingegeben} onClick={() => void speichern()}>
              Position speichern
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge color={TEAM_STATUS_FARBE[team.status]?.badge}>{TEAM_STATUS_LABEL[team.status]}</Badge>
          {x && <Badge color="grau">extern – ohne App</Badge>}
        </div>
        {x && <ExternAngabenListe team={team} />}
        <p className="text-sm">{team.position ? `${positionText(team.position, fmtZeit)}: ${fmtKoordinaten(team.position)}` : 'Noch keine Position.'}</p>
        {darfPosition && (
          <>
            <Button variant="secondary" className="self-start" icon={<Move size={18} />} onClick={onKarte}>
              Auf der Karte verschieben
            </Button>
            <KoordinatenEingabe wert={koordinaten} onChange={setKoordinaten} />
            {eingegeben && <PunktVorschau punkt={eingegeben} art="poi" team={team} />}
            {!x && <p className="text-xs text-gray-600">{AUTO_HINWEIS}</p>}
          </>
        )}
        <Fehler text={fehler} />
      </div>
    </Modal>
  )
}

export function ExternAngabenListe({ team }: { team: LageTeam }) {
  const x = team.extern
  if (!x) return null
  const zeilen = [
    ['Organisation', x.organisation],
    ['Drohne', x.drohne],
    ['Pilot', x.pilot],
    ['Kontakt', x.kontakt],
  ].filter((z): z is [string, string] => !!z[1])
  if (!zeilen.length) return null
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-sm">
      {zeilen.map(([feld, wert]) => (
        <div key={feld} className="contents">
          <dt className="text-gray-600">{feld}</dt>
          <dd className="break-words">{wert}</dd>
        </div>
      ))}
    </dl>
  )
}
