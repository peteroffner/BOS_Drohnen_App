import { LocateFixed, Map as MapIcon, X } from 'lucide-react'
import { lazy, Suspense, useId, useState } from 'react'
import type { Einsatz } from '../../../db/types'
import { Button, Modal, TextInput } from '../../../components/ui'
import { fmtKoordinaten, fmtMeter, istPosition } from '../../karte/geo'
import { startpunktBezeichnungen } from '../../karte/startpunkt'
import type { useStartpunkt } from './FlugStartpunktHook'

// Leaflet erst laden, wenn die Karte gebraucht wird
const StartpunktKarteModal = lazy(() => import('../../karte/StartpunktKarteModal').then((m) => ({ default: m.StartpunktKarteModal })))

type Geo = { art: 'leer' } | { art: 'suche' } | { art: 'fehler'; text: string }

export function StartpunktFeld({ einsatz, sp }: { einsatz: Einsatz; sp: ReturnType<typeof useStartpunkt> }) {
  const listId = useId()
  const [geo, setGeo] = useState<Geo>({ art: 'leer' })
  const [karte, setKarte] = useState(false)
  const vorschlaege = startpunktBezeichnungen(einsatz)

  const ortung = () => {
    if (!('geolocation' in navigator)) {
      setGeo({ art: 'fehler', text: 'Dieses Gerät unterstützt keine Standortbestimmung.' })
      return
    }
    setGeo({ art: 'suche' })
    navigator.geolocation.getCurrentPosition(
      (p) => {
        sp.setPosition({ lat: p.coords.latitude, lng: p.coords.longitude, genauigkeit: Math.round(p.coords.accuracy) })
        setGeo({ art: 'leer' })
      },
      (err) =>
        setGeo({
          art: 'fehler',
          text:
            err.code === err.PERMISSION_DENIED
              ? 'Standortzugriff verweigert – bitte in den Browser-Einstellungen erlauben.'
              : err.code === err.TIMEOUT
                ? 'Standort nicht rechtzeitig ermittelt – bitte erneut versuchen.'
                : 'Position konnte nicht ermittelt werden.',
        }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    )
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-md border border-linie p-3" data-testid="startpunkt-feld">
      <legend className="px-1 text-sm font-bold">Startpunkt</legend>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" icon={<LocateFixed size={18} />} onClick={ortung} disabled={geo.art === 'suche'}>
          {geo.art === 'suche' ? 'Suche Position …' : 'Aktuelle Position'}
        </Button>
        <Button variant="secondary" icon={<MapIcon size={18} />} onClick={() => setKarte(true)}>
          Auf Karte wählen
        </Button>
      </div>
      <p className="text-sm tabular-nums" aria-live="polite" data-testid="startpunkt-anzeige">
        {istPosition(sp.position) ? (
          <>
            <b>{fmtKoordinaten(sp.position)}</b>
            {sp.position.genauigkeit ? ` (Genauigkeit ± ${fmtMeter(Math.round(sp.position.genauigkeit))})` : ''}{' '}
            <button type="button" className="inline-flex min-h-11 items-center gap-1 px-2 font-semibold text-rot-700 underline" onClick={() => sp.setPosition(undefined)}>
              <X size={14} /> Position entfernen
            </button>
          </>
        ) : (
          <span className="text-gray-600">Keine Position erfasst</span>
        )}
      </p>
      {geo.art === 'fehler' && (
        <p role="alert" className="text-sm text-fehler">
          {geo.text}
        </p>
      )}
      <TextInput
        label="Bezeichnung"
        list={listId}
        value={sp.bezeichnung}
        onChange={(e) => sp.setBezeichnung(e.target.value)}
        placeholder="z. B. Einsatzabschnitt 1, Einsatzleitung"
        autoComplete="off"
      />
      <datalist id={listId}>
        {vorschlaege.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>
      {karte && (
        <Suspense
          fallback={
            <Modal open onClose={() => setKarte(false)} title="Startpunkt auf Karte wählen">
              <div className="h-64 rounded-lg bg-flaeche" />
            </Modal>
          }
        >
          <StartpunktKarteModal
            start={sp.position}
            einsatzPosition={einsatz.position}
            onUebernehmen={(p) => {
              sp.setPosition(p)
              setKarte(false)
            }}
            onClose={() => setKarte(false)}
          />
        </Suspense>
      )}
    </fieldset>
  )
}
