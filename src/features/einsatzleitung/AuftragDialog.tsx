import { MapPin, PencilRuler } from 'lucide-react'
import { Button, cx, Modal, Segmented, TextArea } from '../../components/ui'
import type { AuftragArt, AuftragPrioritaet, LageObjekt } from '../../db/types'
import { auftragAendern, auftragErteilen, useAkteur } from './data'
import { Fehler } from './Fehler'
import { AUFTRAG_ART_LABEL, MAX_TEXT, OBJEKT_ART_LABEL, PRIORITAET_LABEL, TEAM_STATUS_LABEL, type LageTeam } from './logik'
import { useAktion } from './ui'

export interface AuftragEntwurf {
  /** gesetzt = vorhandenen Auftrag ändern */
  id?: string
  einsatzId: string
  gebietId: string
  art: AuftragArt
  prioritaet: AuftragPrioritaet
  hinweise: string
}

export const LEERER_AUFTRAG: AuftragEntwurf = { einsatzId: '', gebietId: '', art: 'suche', prioritaet: 'normal', hinweise: '' }

const optionen = <T extends string>(labels: Record<T, string>) => (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }))

function Wahl({ aktiv, onClick, titel, info }: { aktiv: boolean; onClick: () => void; titel: string; info: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={aktiv}
      onClick={onClick}
      className={cx('flex min-h-14 flex-col justify-center rounded-lg border-2 px-3 py-1 text-left', aktiv ? 'border-rot-700 bg-rot-50' : 'border-linie bg-white hover:bg-flaeche')}
    >
      <span className="break-words font-bold">{titel}</span>
      <span className="text-xs text-gray-600">{info}</span>
    </button>
  )
}

export function AuftragDialog({
  lageId,
  entwurf,
  onChange,
  teams,
  gebiete,
  nachbearbeiten,
  onZeichnen,
  onGebiet,
  onClose,
}: {
  lageId: string
  entwurf: AuftragEntwurf
  onChange: (e: AuftragEntwurf) => void
  teams: LageTeam[]
  gebiete: LageObjekt[]
  /** beendete Lage: auch abgemeldete Teams wählbar */
  nachbearbeiten?: boolean
  onZeichnen: () => void
  /** Gebiets-Popup (Koordinaten/KML) öffnen */
  onGebiet: (o: LageObjekt) => void
  onClose: () => void
}) {
  const wer = useAkteur()
  const { fehler, laeuft, ausfuehren } = useAktion()
  const angemeldet = nachbearbeiten || entwurf.id ? teams : teams.filter((t) => t.status !== 'abgemeldet')
  const teamDa = angemeldet.some((t) => t.einsatzId === entwurf.einsatzId) || (!!entwurf.id && !entwurf.einsatzId)
  const extern = angemeldet.find((t) => t.einsatzId === entwurf.einsatzId)?.extern
  const gebiet = gebiete.find((g) => g.id === entwurf.gebietId)
  const titel = entwurf.id ? 'Auftrag bearbeiten' : 'Auftrag erteilen'
  const setze = (teil: Partial<AuftragEntwurf>) => onChange({ ...entwurf, ...teil })

  const erteilen = async () => {
    const eingabe = { einsatzId: entwurf.einsatzId, art: entwurf.art, gebietId: entwurf.gebietId || undefined, prioritaet: entwurf.prioritaet, hinweise: entwurf.hinweise }
    const ok = await ausfuehren(() => (entwurf.id ? auftragAendern(entwurf.id, eingabe, wer) : auftragErteilen(lageId, eingabe, wer)))
    if (ok) onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={titel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button disabled={laeuft || !teamDa} onClick={() => void erteilen()}>
            {entwurf.id ? 'Speichern' : titel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <span className="label">1. Team wählen</span>
          {angemeldet.length === 0 ? (
            <p className="text-sm text-gray-600">Noch kein Team angemeldet. Ordnen Sie zuerst im Reiter „Teams“ einen Einsatz zu.</p>
          ) : (
            <div role="radiogroup" aria-label="Team" className="grid gap-2 sm:grid-cols-3">
              {angemeldet.map((t) => (
                <Wahl key={t.einsatzId} aktiv={entwurf.einsatzId === t.einsatzId} onClick={() => setze({ einsatzId: t.einsatzId })} titel={t.teamName} info={t.extern ? `extern · ${TEAM_STATUS_LABEL[t.status]}` : TEAM_STATUS_LABEL[t.status]} />
              ))}
            </div>
          )}
        </div>
        <div>
          <span className="label">2. Gebiet</span>
          <div role="radiogroup" aria-label="Gebiet" className="grid gap-2 sm:grid-cols-3">
            <Wahl aktiv={!entwurf.gebietId} onClick={() => setze({ gebietId: '' })} titel="Ohne Gebiet" info="nur Auftrag" />
            {gebiete.map((g) => (
              <Wahl key={g.id} aktiv={entwurf.gebietId === g.id} onClick={() => setze({ gebietId: g.id })} titel={g.name} info={OBJEKT_ART_LABEL[g.art]} />
            ))}
          </div>
          <Button variant="secondary" className="mt-2" icon={<PencilRuler size={18} />} onClick={onZeichnen}>
            Neues Gebiet zeichnen
          </Button>
        </div>
        {extern && (
          <div role="note" className="flex flex-col items-start gap-2 rounded-md bg-warn-bg px-3 py-2 text-sm font-semibold text-warn">
            <span>Externes Team ohne App: Auftrag per Funk/Telefon übermitteln, Gebiet per Koordinaten/KML weitergeben.</span>
            {gebiet && (
              <Button variant="secondary" className="max-w-full" icon={<MapPin size={18} />} onClick={() => onGebiet(gebiet)}>
                <span className="truncate">{gebiet.name}: Koordinaten/KML</span>
              </Button>
            )}
          </div>
        )}
        <Segmented label="3. Art des Auftrags" value={entwurf.art} onChange={(art) => setze({ art })} options={optionen(AUFTRAG_ART_LABEL)} />
        <Segmented label="4. Priorität" value={entwurf.prioritaet} onChange={(prioritaet) => setze({ prioritaet })} options={optionen(PRIORITAET_LABEL)} />
        <TextArea label="5. Hinweise an das Team" value={entwurf.hinweise} maxLength={MAX_TEXT} onChange={(e) => setze({ hinweise: e.target.value })} />
        <Fehler text={fehler} />
      </div>
    </Modal>
  )
}
