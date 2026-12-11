import { PencilLine } from 'lucide-react'
import { useState } from 'react'
import { Button, Modal, TextArea } from '../../../components/ui'
import { kommentarFehler, kommentarGueltig } from '../logic/aenderung'

/** Pflicht-Kommentar vor der Administrator-Bearbeitung eines abgeschlossenen Einsatzes */
export function AenderungDialog({
  offen,
  onClose,
  onStart,
}: {
  offen: boolean
  onClose: () => void
  /** legt den Protokolleintrag an und schaltet die Bearbeitung frei */
  onStart: (kommentar: string) => Promise<void>
}) {
  const [text, setText] = useState('')
  const [beruehrt, setBeruehrt] = useState(false)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')
  const schliessen = () => {
    setText('')
    setBeruehrt(false)
    setFehler('')
    onClose()
  }
  const hinweis = beruehrt ? kommentarFehler(text) : null
  return (
    <Modal
      open={offen}
      onClose={schliessen}
      title="Was wird geändert und warum?"
      footer={
        <>
          <Button variant="secondary" onClick={schliessen}>
            Abbrechen
          </Button>
          <Button
            icon={<PencilLine size={18} />}
            disabled={!kommentarGueltig(text) || laeuft}
            onClick={async () => {
              setLaeuft(true)
              setFehler('')
              try {
                await onStart(text)
                schliessen()
              } catch (err) {
                console.error(err)
                setFehler('Die Bearbeitung konnte nicht freigeschaltet werden.')
              } finally {
                setLaeuft(false)
              }
            }}
          >
            Bearbeitung starten
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-anthrazit">
        <p className="rounded-md border border-linie bg-flaeche p-3 text-sm">
          Der Einsatz ist abgeschlossen. Änderungen als Administrator werden mit Ihrem Kommentar, Namen und Zeitpunkt im Änderungsprotokoll festgehalten
          und können nicht gelöscht werden. Unterschriften, Status und Abschlusszeit bleiben unverändert.
        </p>
        <TextArea
          label="Kommentar (Pflicht, mindestens 10 Zeichen)"
          rows={4}
          value={text}
          autoFocus
          onChange={(e) => setText(e.target.value)}
          onBlur={() => setBeruehrt(true)}
          placeholder="z. B. Landezeit Flug 2 korrigiert – Eingabefehler laut Rücksprache mit Pilot"
          hint={hinweis ? <span className="font-semibold text-fehler">{hinweis}</span> : undefined}
        />
        {fehler && (
          <p role="alert" className="font-semibold text-fehler">
            {fehler}
          </p>
        )}
      </div>
    </Modal>
  )
}
