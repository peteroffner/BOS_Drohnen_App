import { LocateFixed } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CircleMarker, MapContainer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import type { Position } from '../../db/types'
import { Button, Modal } from '../../components/ui'
import { fmtKoordinaten, istPosition, OESTERREICH_MITTE, OESTERREICH_ZOOM } from './geo'
import { GroesseBeobachten, OsmKacheln } from './KartenLayer'

/** Tippen auf die Karte setzt den Marker */
function TippenSetztMarker({ onWahl }: { onWahl: (p: Position) => void }) {
  useMapEvents({ click: (e) => onWahl({ lat: e.latlng.lat, lng: e.latlng.lng }) })
  return null
}

/** Zentriert die Karte, sobald eine (neue) Position für den Ausschnitt vorliegt */
function Zentrieren({ pos, zoom }: { pos?: Position; zoom: number }) {
  const map = useMap()
  useEffect(() => {
    if (pos) map.setView([pos.lat, pos.lng], zoom)
  }, [map, pos, zoom])
  return null
}

/**
 * Startpunkt auf der Karte wählen (Leaflet/OSM). Startet zentriert auf `start` (bisheriger Startpunkt),
 * sonst `einsatzPosition`, sonst – falls erlaubt – auf der GPS-Position, sonst Österreich.
 * Marker per `CircleMarker` (die Standard-Icons von Leaflet funktionieren im Vite-Build nicht).
 */
export function StartpunktKarteModal({
  start,
  einsatzPosition,
  onUebernehmen,
  onClose,
}: {
  start?: Position
  einsatzPosition?: Position
  onUebernehmen: (p: Position) => void
  onClose: () => void
}) {
  const [wahl, setWahl] = useState<Position | undefined>(istPosition(start) ? { lat: start.lat, lng: start.lng } : undefined)
  const vorgabe = istPosition(start) ? start : istPosition(einsatzPosition) ? einsatzPosition : undefined
  const [gps, setGps] = useState<Position | undefined>()
  const [gpsFehler, setGpsFehler] = useState('')

  const gpsHolen = () => {
    if (!('geolocation' in navigator)) {
      setGpsFehler('Dieses Gerät unterstützt keine Standortbestimmung.')
      return
    }
    setGpsFehler('')
    navigator.geolocation.getCurrentPosition(
      (p) => setGps({ lat: p.coords.latitude, lng: p.coords.longitude, genauigkeit: Math.round(p.coords.accuracy) }),
      (err) => setGpsFehler(err.code === err.PERMISSION_DENIED ? 'Standortzugriff verweigert – bitte im Browser erlauben.' : 'Position konnte nicht ermittelt werden.'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    )
  }
  // Ohne bekannte Position einmalig den eigenen Standort für den Kartenausschnitt versuchen
  useEffect(() => {
    if (!vorgabe) gpsHolen()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const mitte: [number, number] = vorgabe ? [vorgabe.lat, vorgabe.lng] : OESTERREICH_MITTE
  const zoom = vorgabe ? 17 : OESTERREICH_ZOOM

  return (
    <Modal
      open
      onClose={onClose}
      title="Startpunkt auf Karte wählen"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button disabled={!wahl} onClick={() => wahl && onUebernehmen(wahl)}>
            Startpunkt übernehmen
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm text-gray-700">Auf die Karte tippen, um den Startpunkt zu setzen. Der Marker lässt sich durch erneutes Tippen verschieben.</p>
        <div className="relative isolate z-0 overflow-hidden rounded-lg border border-linie" style={{ height: 'min(55vh, 420px)' }} data-testid="startpunkt-karte">
          <MapContainer center={mitte} zoom={zoom} scrollWheelZoom className="h-full w-full">
            <OsmKacheln />
            <GroesseBeobachten />
            <TippenSetztMarker onWahl={setWahl} />
            <Zentrieren pos={gps} zoom={17} />
            {gps && (
              <CircleMarker center={[gps.lat, gps.lng]} radius={6} pathOptions={{ className: 'stroke-white fill-blau', weight: 2, fillOpacity: 1 }}>
                <Tooltip>Eigener Standort</Tooltip>
              </CircleMarker>
            )}
            {wahl && (
              <CircleMarker center={[wahl.lat, wahl.lng]} radius={9} pathOptions={{ className: 'stroke-white fill-rot-700', weight: 3, fillOpacity: 1 }}>
                <Tooltip permanent direction="top">
                  Startpunkt
                </Tooltip>
              </CircleMarker>
            )}
          </MapContainer>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" icon={<LocateFixed size={18} />} onClick={gpsHolen}>
            Mein Standort
          </Button>
          <span className="text-sm tabular-nums" data-testid="startpunkt-wahl" aria-live="polite">
            {wahl ? `Gewählt: ${fmtKoordinaten(wahl)}` : 'Noch kein Punkt gewählt'}
          </span>
        </div>
        {gpsFehler && (
          <p role="alert" className="text-sm text-fehler">
            {gpsFehler}
          </p>
        )}
      </div>
    </Modal>
  )
}
