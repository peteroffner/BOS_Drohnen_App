/**
 * Lagekarte. Namen (aus dem Sync, also fremde Eingaben) nur als React-Kinder von <Tooltip>,
 * divIcon-HTML nur aus festen Zeichenketten.
 */
import L from 'leaflet'
import { useEffect, useMemo, useRef } from 'react'
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import type { GeoPunkt, LageObjekt, LageObjektArt, TeamStatus } from '../../db/types'
import { OESTERREICH_MITTE, OESTERREICH_ZOOM } from '../karte/geo'
import { GroesseBeobachten, OsmKacheln } from '../karte/KartenLayer'
import { farbePruefen, punktGueltig, TEAM_STATUS_LABEL, type LageTeam } from './logik'
import { GEBIET_FARBE, TEAM_STATUS_FARBE } from './ui'

export type KartenModus = 'ansicht' | 'gebiet' | 'punkt'

const svg = (inhalt: string) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inhalt}</svg>`

const icon = (farbe: string, inhalt: string, form: string, anker: [number, number] = [17, 17]) =>
  L.divIcon({
    className: '',
    iconSize: [34, 34],
    iconAnchor: anker,
    html: `<div style="width:34px;height:34px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:${farbe};border:3px solid #fff;border-radius:${form};box-shadow:0 1px 4px rgba(0,0,0,.5)">${inhalt}</div>`,
  })

const PUNKT_ICON: Record<LageObjektArt, L.DivIcon> = {
  poi: icon('#1d5fa8', svg('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9"/>'), '50%'),
  gefahr: icon('#8a5a00', svg('<path d="M12 4 2 20h20z"/><path d="M12 10v4M12 17v.5"/>'), '8px'),
  startpunkt: icon('#101010', svg('<path d="M7 5v14M17 5v14M7 12h10"/>'), '8px'),
  befund: icon('#a81010', svg('<path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/>'), '50% 50% 50% 0', [0, 34]),
  sperrzone: icon('#a81010', svg('<circle cx="12" cy="12" r="8"/><path d="M6 6l12 12"/>'), '50%'),
  suchgebiet: icon('#1d5fa8', svg('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>'), '50%'),
}

const DROHNE = svg('<circle cx="5" cy="5" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="5" cy="19" r="3"/><circle cx="19" cy="19" r="3"/><path d="M7 7l10 10M17 7 7 17"/>')
const TEAM_ICON = Object.fromEntries(
  Object.entries(TEAM_STATUS_FARBE).map(([s, f]) => [s, icon(f.hex, DROHNE, '50%')]),
) as Record<TeamStatus, L.DivIcon>

const paar = (p: GeoPunkt): [number, number] => [p.lat, p.lng]

/** Nur darstellbare Geometrien (Daten kommen aus dem Sync) */
function darstellbar(o: LageObjekt): boolean {
  const g = o.geometrie
  if (g?.typ === 'punkt') return punktGueltig(g)
  return g?.typ === 'polygon' && Array.isArray(g.punkte) && g.punkte.length >= 3 && g.punkte.every(punktGueltig)
}

function objektFarbe(o: LageObjekt): string {
  try {
    return farbePruefen(o.farbe) ?? GEBIET_FARBE[o.art] ?? '#1d5fa8'
  } catch {
    return GEBIET_FARBE[o.art] ?? '#1d5fa8'
  }
}

function Klicks({ aktiv, onKlick }: { aktiv: boolean; onKlick: (p: GeoPunkt) => void }) {
  const map = useMapEvents({
    click: (e) => {
      if (aktiv) {
        const p = e.latlng.wrap()
        onKlick({ lat: p.lat, lng: p.lng })
      }
    },
  })
  useEffect(() => {
    if (aktiv) map.doubleClickZoom.disable()
    else map.doubleClickZoom.enable()
    map.getContainer().style.cursor = aktiv ? 'crosshair' : ''
  }, [map, aktiv])
  return null
}

/** Einmal auf den Lagemittelpunkt bzw. den Inhalt zoomen, sobald vorhanden */
function Ausschnitt({ mitte, punkte }: { mitte?: GeoPunkt; punkte: GeoPunkt[] }) {
  const map = useMap()
  const fertig = useRef(false)
  useEffect(() => {
    if (fertig.current) return
    if (punkte.length) {
      map.fitBounds(L.latLngBounds(punkte.map(paar)), { padding: [40, 40], maxZoom: 16 })
    } else if (mitte && punktGueltig(mitte)) {
      map.setView(paar(mitte), 15)
    } else return
    fertig.current = true
  }, [map, mitte, punkte])
  return null
}

export function LageKarte({
  mitte,
  objekte,
  teams,
  modus,
  entwurf,
  eigene,
  onPunkt,
  onObjekt,
}: {
  mitte?: GeoPunkt
  objekte: LageObjekt[]
  teams: LageTeam[]
  modus: KartenModus
  /** Eckpunkte des Gebiets, das gerade gezeichnet wird */
  entwurf: GeoPunkt[]
  eigene?: GeoPunkt
  onPunkt: (p: GeoPunkt) => void
  onObjekt: (o: LageObjekt) => void
}) {
  const sichtbar = useMemo(() => objekte.filter(darstellbar), [objekte])
  const teamsMitPosition = teams.filter((t) => t.status !== 'abgemeldet' && punktGueltig(t.position))
  const alle = useMemo(
    () => [
      ...sichtbar.flatMap((o) => (o.geometrie.typ === 'punkt' ? [o.geometrie] : o.geometrie.punkte)),
      ...teams.flatMap((t) => (punktGueltig(t.position) ? [t.position!] : [])),
    ],
    [sichtbar, teams],
  )
  const bearbeiten = modus !== 'ansicht'
  return (
    <MapContainer center={OESTERREICH_MITTE} zoom={OESTERREICH_ZOOM} scrollWheelZoom className="h-full w-full">
      <OsmKacheln />
      <GroesseBeobachten />
      <Klicks aktiv={bearbeiten} onKlick={onPunkt} />
      <Ausschnitt mitte={mitte} punkte={alle} />
      {sichtbar.map((o) => {
        const g = o.geometrie
        // im Zeichenmodus nicht anklickbar, damit Tippen Punkte setzt (Neuaufbau über key)
        const key = `${o.id}-${bearbeiten}`
        const events = { click: () => onObjekt(o) }
        if (g.typ === 'polygon') {
          const farbe = objektFarbe(o)
          const sperre = o.art === 'sperrzone'
          return (
            <Polygon
              key={key}
              positions={g.punkte.map(paar)}
              interactive={!bearbeiten}
              eventHandlers={events}
              pathOptions={{ color: farbe, fillColor: farbe, weight: sperre ? 4 : 3, fillOpacity: sperre ? 0.3 : 0.15, dashArray: sperre ? '10 7' : undefined }}
            >
              <Tooltip permanent direction="center">
                {o.name}
              </Tooltip>
            </Polygon>
          )
        }
        return (
          <Marker key={key} position={paar(g)} icon={PUNKT_ICON[o.art] ?? PUNKT_ICON.poi} interactive={!bearbeiten}
            eventHandlers={events}
            keyboard={!bearbeiten}
            // Befunde entstehen am Standort des Teams – nicht vom Team-Marker verdecken lassen
            zIndexOffset={o.art === 'befund' ? 1000 : 0}
          >
            <Tooltip direction="top" offset={o.art === 'befund' ? [17, -34] : [0, -18]}>
              {o.name}
            </Tooltip>
          </Marker>
        )
      })}
      {teamsMitPosition.map((t) => (
        <Marker key={`${t.einsatzId}-${bearbeiten}`} position={paar(t.position!)} icon={TEAM_ICON[t.status] ?? TEAM_ICON.bereit} interactive={!bearbeiten} zIndexOffset={500}>
          <Tooltip permanent direction="bottom" offset={[0, 16]}>
            {t.teamName} · {TEAM_STATUS_LABEL[t.status]}
          </Tooltip>
        </Marker>
      ))}
      {eigene && <CircleMarker center={paar(eigene)} radius={6} interactive={false} pathOptions={{ color: '#fff', weight: 3, fillColor: '#1f7a3a', fillOpacity: 1 }} />}
      {modus === 'gebiet' && entwurf.length > 0 && (
        <>
          {entwurf.length >= 3 ? (
            <Polygon positions={entwurf.map(paar)} interactive={false} pathOptions={{ color: '#101010', weight: 3, dashArray: '6 6', fillOpacity: 0.12 }} />
          ) : (
            <Polyline positions={entwurf.map(paar)} interactive={false} pathOptions={{ color: '#101010', weight: 3, dashArray: '6 6' }} />
          )}
          {entwurf.map((p, i) => (
            <CircleMarker key={i} center={paar(p)} radius={7} interactive={false} pathOptions={{ color: '#fff', weight: 3, fillColor: '#101010', fillOpacity: 1 }} />
          ))}
        </>
      )}
    </MapContainer>
  )
}
