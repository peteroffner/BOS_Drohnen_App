import { Lock, Save } from 'lucide-react'
import { useState } from 'react'
import { Button, Modal } from '../../components/ui'
import { entzogenBereinigen } from '../../lib/freigaben'
import { rollenLabel, type Rolle } from '../../lib/rechte'
import { supabase } from '../../lib/supabase'
import { dbFehlerText, mitgliedName, type MitgliedZeile } from '../auth/logik'
import { FreischaltungenBaum } from './FreischaltungenBaum'

/** Freischaltungen eines Benutzers bearbeiten (nur Administrator). Speichern über die RPC mitglied_entzogen_setzen. */
export function FreischaltungenDialog({
  mitglied,
  onClose,
  onGespeichert,
}: {
  mitglied: MitgliedZeile | null
  onClose: () => void
  onGespeichert: (m: MitgliedZeile) => Promise<void>
}) {
  return (
    <Modal open={!!mitglied} onClose={onClose} title={mitglied ? `Freischaltungen – ${mitgliedName(mitglied)}` : ''}>
      {mitglied && <Inhalt key={mitglied.user_id} mitglied={mitglied} onClose={onClose} onGespeichert={onGespeichert} />}
    </Modal>
  )
}

function Inhalt({ mitglied, onClose, onGespeichert }: { mitglied: MitgliedZeile; onClose: () => void; onGespeichert: (m: MitgliedZeile) => Promise<void> }) {
  const [entzogen, setEntzogen] = useState<string[]>(mitglied.entzogen ?? [])
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState<string>()
  const rolle: Rolle = mitglied.rolle

  if (rolle === 'admin')
    return (
      <p role="note" className="flex items-start gap-2 rounded-md border border-linie bg-flaeche p-3 text-sm font-semibold text-gray-700">
        <Lock size={18} className="mt-0.5 shrink-0" />
        Administratoren haben immer Zugriff auf alle Module und Funktionen. Zum Einschränken zuerst die Rolle ändern.
      </p>
    )

  const speichern = async () => {
    if (!supabase) return
    setLaeuft(true)
    setFehler(undefined)
    const liste = entzogenBereinigen(entzogen, rolle)
    const { error } = await supabase.rpc('mitglied_entzogen_setzen', { p_user_id: mitglied.user_id, p_entzogen: liste })
    setLaeuft(false)
    if (error) return setFehler(dbFehlerText(error))
    await onGespeichert({ ...mitglied, entzogen: liste })
    onClose()
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-gray-700">
        Rolle: <b>{rollenLabel(rolle)}</b>. Die Rolle ist die Obergrenze – hier kannst du nur Module und Funktionen <b>abschalten</b>. Für mehr Rechte die Rolle ändern.
        Die Änderung gilt sofort (spätestens beim nächsten Öffnen der App durch den Benutzer).
      </p>
      <FreischaltungenBaum rolle={rolle} entzogen={entzogen} onChange={setEntzogen} />
      {fehler && (
        <p role="alert" className="rounded-md border border-rot-200 bg-fehler-bg p-3 font-semibold text-fehler">
          {fehler}
        </p>
      )}
      <div className="sticky bottom-0 -mx-4 -mb-4 flex justify-end gap-2 border-t border-linie bg-white px-4 py-3">
        <Button variant="secondary" onClick={onClose}>
          Abbrechen
        </Button>
        <Button icon={<Save size={18} />} onClick={() => void speichern()} disabled={laeuft}>
          {laeuft ? 'Speichern …' : 'Speichern'}
        </Button>
      </div>
    </div>
  )
}
