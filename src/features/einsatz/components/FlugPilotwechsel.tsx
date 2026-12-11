import { Repeat, UserRound } from 'lucide-react'
import { useState } from 'react'
import type { Einsatz, Flug, Pilot } from '../../../db/types'
import { Button, Modal } from '../../../components/ui'
import { jetzt } from '../../../db/db'
import { aktuellerPilotId } from '../../../lib/stats'
import { aendereEinsatz } from '../data'
import { rolleName } from '../logic/einsatz'
import { flugPilotName, wechselKandidaten } from './FlugLogik'

/**
 * Karte des laufenden Flugs: zeigt deutlich den fliegenden Piloten und erlaubt den Wechsel.
 */
export function PilotAmSteuer({ einsatz, flug, piloten }: { einsatz: Einsatz; flug: Flug; piloten: Pilot[] }) {
  const [offen, setOffen] = useState(false)
  const aktuell = aktuellerPilotId(flug)
  const name = flugPilotName(einsatz, piloten, aktuell) || rolleName(einsatz.rollen.pilot) || 'Pilot ?'
  const kandidaten = wechselKandidaten(einsatz, flug)
  const wechsel = (flug.pilotWechsel ?? []).length
  return (
    <div className="mb-4 rounded-lg border-2 border-ok bg-ok-bg p-3 text-left" data-testid="pilot-am-steuer">
      <div className="flex flex-wrap items-center gap-3">
        <UserRound size={28} className="shrink-0 text-ok" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold uppercase tracking-widest text-ok">Am Steuer</div>
          <div className="break-words text-xl font-bold text-dunkel" data-testid="aktueller-pilot">
            {name}
          </div>
          {wechsel > 0 && <div className="text-xs text-gray-700">{wechsel === 1 ? '1 Pilotwechsel' : `${wechsel} Pilotwechsel`} in diesem Flug</div>}
        </div>
        <Button variant="ok" icon={<Repeat size={20} />} onClick={() => setOffen(true)} disabled={kandidaten.length === 0} className="w-full sm:w-auto">
          Pilot wechseln
        </Button>
      </div>
      {kandidaten.length === 0 && <p className="mt-2 text-sm text-gray-700">Kein weiterer Pilot im Einsatz eingetragen – weitere Piloten in Schritt 1 – Einsatzdaten ergänzen.</p>}
      {offen && <PilotWechselModal einsatz={einsatz} flug={flug} piloten={piloten} onClose={() => setOffen(false)} />}
    </div>
  )
}

function PilotWechselModal({ einsatz, flug, piloten, onClose }: { einsatz: Einsatz; flug: Flug; piloten: Pilot[]; onClose: () => void }) {
  const kandidaten = wechselKandidaten(einsatz, flug)
  const [neu, setNeu] = useState('')
  const aktuellName = flugPilotName(einsatz, piloten, aktuellerPilotId(flug))
  const neuName = flugPilotName(einsatz, piloten, neu)
  return (
    <Modal
      open
      onClose={onClose}
      title={`Flug ${flug.nr} – Pilot wechseln`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            variant="ok"
            disabled={!neu}
            icon={<Repeat size={20} />}
            onClick={async () => {
              const zeit = jetzt()
              await aendereEinsatz(einsatz.id, (e) => {
                const f = e.fluege.find((x) => x.id === flug.id)
                // Doppeltipp / Sync: nur bei laufendem Flug und wenn der Zielpilot nicht schon fliegt
                if (!f || f.landung || aktuellerPilotId(f) === neu) return
                ;(f.pilotWechsel ??= []).push({ zeit, pilotId: neu })
              })
              onClose()
            }}
          >
            Wechsel bestätigen
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>
          Aktuell fliegt <b>{aktuellName || 'unbekannt'}</b>. Der Wechsel gilt ab „jetzt“ – der Flug läuft weiter und bleibt ein Flug.
        </p>
        <div role="radiogroup" aria-label="Neuer Pilot" className="flex flex-col gap-2">
          {kandidaten.map((id) => {
            const gewaehlt = neu === id
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={gewaehlt}
                onClick={() => setNeu(id)}
                className={`flex min-h-12 items-center gap-3 rounded-md border-2 px-3 py-2 text-left text-lg font-semibold ${gewaehlt ? 'border-ok bg-ok-bg text-dunkel' : 'border-linie bg-white text-anthrazit hover:bg-flaeche'}`}
              >
                <span aria-hidden className={`inline-block h-5 w-5 shrink-0 rounded-full border-2 ${gewaehlt ? 'border-ok bg-ok' : 'border-gray-400'}`} />
                {flugPilotName(einsatz, piloten, id) || id}
              </button>
            )
          })}
        </div>
        {neu && (
          <p className="rounded-md bg-flaeche p-2 text-sm" aria-live="polite">
            {aktuellName || 'Pilot'} → <b>{neuName}</b>
          </p>
        )}
      </div>
    </Modal>
  )
}
