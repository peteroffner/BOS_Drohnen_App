/** Externes Drohnenteam ohne App anlegen bzw. bearbeiten (nur Einsatzleitung) */
import { useState } from 'react'
import { Button, Modal, TextInput } from '../../components/ui'
import { externesTeamSpeichern, useAkteur } from './data'
import { Fehler } from './Fehler'
import { MAX_EXTERN, MAX_TEAMNAME, type LageTeam } from './logik'
import { useAktion } from './ui'

export function ExternDialog({ lageId, team, onClose }: { lageId: string; team?: LageTeam; onClose: () => void }) {
  const wer = useAkteur()
  const { fehler, laeuft, ausfuehren } = useAktion()
  const [f, setF] = useState({
    teamName: team?.teamName ?? '',
    organisation: team?.extern?.organisation ?? '',
    drohne: team?.extern?.drohne ?? '',
    pilot: team?.extern?.pilot ?? '',
    kontakt: team?.extern?.kontakt ?? '',
  })
  const feld = (name: keyof typeof f, label: string, placeholder: string, max = MAX_EXTERN) => (
    <TextInput label={label} value={f[name]} placeholder={placeholder} maxLength={max} onChange={(e) => setF((alt) => ({ ...alt, [name]: e.target.value }))} />
  )
  const speichern = async () => {
    if (await ausfuehren(() => externesTeamSpeichern(lageId, { ...f, id: team?.einsatzId }, wer))) onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={team ? 'Externes Team bearbeiten' : 'Externes Team hinzufügen'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button disabled={laeuft || !f.teamName.trim()} onClick={() => void speichern()}>
            Speichern
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm text-gray-600">Für Drohnenteams, die die App nicht nutzen. Status und Position tragen Sie selbst ein; ins Flugbuch kommt nichts.</p>
        {feld('teamName', 'Teamname', 'z. B. Rotes Kreuz 1', MAX_TEAMNAME)}
        {feld('organisation', 'Organisation', 'z. B. Rotes Kreuz Bezirk')}
        {feld('drohne', 'Drohne', 'z. B. DJI Matrice 30T')}
        {feld('pilot', 'Pilot', 'Name')}
        {feld('kontakt', 'Kontakt', 'Funkrufname oder Telefon')}
        <Fehler text={fehler} />
      </div>
    </Modal>
  )
}
