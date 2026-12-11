import { Clock, CornerDownRight } from 'lucide-react'
import type { Einsatz } from '../../../db/types'
import { Button, Card, Checkbox, cx } from '../../../components/ui'
import { jetzt } from '../../../db/db'
import { fmtDatumZeit, fromLocalInput, toLocalInput } from '../../../lib/format'
import { laufenderFlug } from '../logic/einsatz'
import { alteEinsatzendeEintraege, einsatzendeZeilen, FLUGDIENST_AKTIV_LABEL } from '../logic/einsatzende'
import type { EinsatzendeZeitKey } from '../logic/einsatzende'
import { aendereEinsatz } from '../data'

/** Flugbetrieb ist mit der ersten Abmeldung beendet → Nachbereitung (nur ohne laufenden Flug) */
function nachbereitungWennMoeglich(e: Einsatz) {
  if (!laufenderFlug(e) && (e.status === 'vorbereitung' || e.status === 'laufend')) e.status = 'nachbereitung'
}

/** Schritt 6: Abmeldungen beim Einsatzende */
export function EinsatzendeSchritt({ einsatz, gesperrt }: { einsatz: Einsatz; gesperrt: boolean }) {
  const laeuft = !!laufenderFlug(einsatz)
  const ende = einsatz.einsatzende ?? {}
  const setze = (key: EinsatzendeZeitKey, wert: string | undefined) =>
    aendereEinsatz(einsatz.id, (e) => {
      e.einsatzende = { ...e.einsatzende, [key]: wert }
      if (wert) nachbereitungWennMoeglich(e)
    })
  const alt = alteEinsatzendeEintraege(ende)

  return (
    <Card title="Einsatzende – Abmeldung">
      {laeuft && !gesperrt && (
        <p role="alert" className="mb-3 rounded-md bg-fehler-bg p-3 font-semibold text-fehler">
          Es läuft noch ein Flug. Bitte zuerst landen (Schritt 5).
        </p>
      )}
      <div className="flex flex-col divide-y divide-linie">
        {einsatzendeZeilen(ende).map((z) => (
          <div key={z.key}>
            <ZeitZeile label={z.label} wert={z.zeit} eingerueckt={z.eingerueckt} gesperrt={gesperrt} onSetze={(w) => void setze(z.key, w)} />
            {z.key === 'einsatzleiter' && (
              <div className="border-t border-linie py-2">
                <Checkbox
                  checked={!!ende.flugdienstAktiv}
                  disabled={gesperrt}
                  label={FLUGDIENST_AKTIV_LABEL}
                  hint="Nur dann ist eine Abmeldung beim Flugdienst erforderlich."
                  onChange={(v) =>
                    void aendereEinsatz(einsatz.id, (e) => {
                      e.einsatzende = { ...e.einsatzende, flugdienstAktiv: v || undefined }
                    })
                  }
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {alt.length > 0 && (
        <div className="mt-3 rounded-md border border-linie bg-flaeche p-3 text-sm">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-600">Frühere Erfassung</p>
          <ul className="flex flex-col gap-0.5">
            {alt.map((a) => (
              <li key={a.label}>
                {a.label}: <span className="font-semibold tabular-nums">{fmtDatumZeit(a.zeit)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!gesperrt && (einsatz.status === 'vorbereitung' || einsatz.status === 'laufend') && !laeuft && (
        <div className="mt-3">
          <Button variant="secondary" onClick={() => void aendereEinsatz(einsatz.id, nachbereitungWennMoeglich)}>
            Flugbetrieb beenden → Nachbereitung
          </Button>
        </div>
      )}
    </Card>
  )
}

function ZeitZeile({
  label,
  wert,
  eingerueckt,
  gesperrt,
  onSetze,
}: {
  label: string
  wert?: string
  eingerueckt?: boolean
  gesperrt: boolean
  onSetze: (wert: string | undefined) => void
}) {
  return (
    <div className={cx('flex flex-col gap-2 py-3 sm:flex-row sm:items-center', eingerueckt && 'ml-4 border-l-4 border-linie pl-3 sm:ml-8')}>
      <span className="flex items-start gap-1 font-semibold sm:w-80">
        {eingerueckt && <CornerDownRight size={18} className="mt-0.5 shrink-0 text-gray-500" aria-hidden />}
        {label}
      </span>
      <div className="flex flex-1 flex-wrap items-center gap-2">
        <input
          type="datetime-local"
          aria-label={`${label} – Zeit`}
          className="input min-h-11 max-w-[15rem]"
          value={toLocalInput(wert)}
          disabled={gesperrt}
          onChange={(e) => onSetze(fromLocalInput(e.target.value))}
        />
        {!gesperrt && (
          <Button variant={wert ? 'secondary' : 'primary'} icon={<Clock size={18} />} onClick={() => onSetze(jetzt())} aria-label={`${label}: jetzt`}>
            Jetzt
          </Button>
        )}
      </div>
    </div>
  )
}
