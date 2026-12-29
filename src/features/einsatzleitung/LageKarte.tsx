/**
 * Lagekarte. Namen (aus dem Sync, also fremde Eingaben) nur als React-Kinder von <Tooltip>,
 * divIcon-HTML nur aus festen Zeichenketten.
 */
import L from 'leaflet'
import { useEffect, useMemo, useRef } from 'react'
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import type { GeoPunkt, LageGeometrie, LageObjekt, LageObjektArt, LageSymbol, TeamStatus } from '../../db/types'
import { OESTERREICH_MITTE, OESTERREICH_ZOOM } from '../karte/geo'
import { GroesseBeobachten, OsmKacheln } from '../karte/KartenLayer'
import { farbePruefen, kantenMitte, MAX_POLYGON_PUNKTE, punktEinfuegen, punktGueltig, punktVerschieben, TEAM_STATUS_LABEL, type LageTeam } from './logik'
import { symbolInhalt } from './symbole'
import { GEBIET_FARBE, TEAM_STATUS_FARBE } from './ui'

export type KartenModus = 'ansicht' | 'gebiet' | 'punkt' | 'form' | 'team'

/** Arbeitskopie beim Ändern von Position bzw. Form */
export interface FormBearbeitung {
  objekt: LageObjekt
  geometrie: LageGeometrie
  /** ausgewählter Eckpunkt */
  auswahl?: number
}

const svg = (inhalt: string) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inhalt}</svg>`

const icon = (farbe: string, inhalt: string, form: string, anker: [number, number] = [17, 17], rand = '3px solid #fff') =>
  L.divIcon({
    className: '',
    iconSize: [34, 34],
    iconAnchor: anker,
    html: `<div style="width:34px;height:34px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:${farbe};border:${rand};border-radius:${form};box-shadow:0 1px 4px rgba(0,0,0,.5)">${inhalt}</div>`,
  })

/** Grundfarbe und Form je Art */
const PUNKT_STIL: Record<LageObjektArt, { farbe: string; form: string; anker?: [number, number] }> = {
  poi: { farbe: '#1d5fa8', form: '50%' },
  gefahr: { farbe: '#8a5a00', form: '8px' },
  startpunkt: { farbe: '#101010', form: '8px' },
  befund: { farbe: '#a81010', form: '50% 50% 50% 0', anker: [0, 34] },
  sperrzone: { farbe: '#a81010', form: '50%' },
  suchgebiet: { farbe: '#1d5fa8', form: '50%' },
}

const punktIcons = new Map<string, L.DivIcon>()
/** Ins HTML gelangen nur feste Zeichenketten und eine geprüfte #rrggbb-Farbe */
function punktIcon(art: LageObjektArt, symbol?: unknown, farbe?: string): L.DivIcon {
  const stil = Object.hasOwn(PUNKT_STIL, art) ? PUNKT_STIL[art] : PUNKT_STIL.poi
  const hintergrund = farbe && /^#[0-9a-fA-F]{6}$/.test(farbe) ? farbe : stil.farbe
  const inhalt = svg(symbolInhalt(symbol, art))
  const key = `${stil.form}|${hintergrund}|${inhalt}`
  let i = punktIcons.get(key)
  if (!i) punktIcons.set(key, (i = icon(hintergrund, inhalt, stil.form, stil.anker)))
  return i
}

const DROHNE = svg('<circle cx="5" cy="5" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="5" cy="19" r="3"/><circle cx="19" cy="19" r="3"/><path d="M7 7l10 10M17 7 7 17"/>')
const teamIcons = (rand?: string) =>
  Object.fromEntries(Object.entries(TEAM_STATUS_FARBE).map(([s, f]) => [s, icon(f.hex, DROHNE, '50%', [17, 17], rand)])) as Record<TeamStatus, L.DivIcon>
const TEAM_ICON = teamIcons()
/** externe Teams ohne App: gestrichelter Rand */
const EXTERN_ICON = teamIcons('3px dashed #101010;outline:2px solid #fff')

const teamIcon = (t: Pick<LageTeam, 'status' | 'extern'>) => {
  const satz = t.extern ? EXTERN_ICON : TEAM_ICON
  return satz[t.status] ?? satz.bereit
}

const paar = (p: GeoPunkt): [number, number] => [p.lat, p.lng]

/** Ziehgriff: große Tippfläche, kleiner sichtbarer Kreis (nur feste Zeichenketten) */
const griff = (flaeche: number, punkt: number, farbe: string, rand: string, zeichen = '') =>
  L.divIcon({
    className: '',
    iconSize: [flaeche, flaeche],
    iconAnchor: [flaeche / 2, flaeche / 2],
    html: `<div style="width:${flaeche}px;height:${flaeche}px;display:flex;align-items:center;justify-content:center"><div style="width:${punkt}px;height:${punkt}px;box-sizing:border-box;border-radius:50%;background:${farbe};border:3px solid ${rand};box-shadow:0 1px 4px rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font:bold 13px/1 sans-serif;color:${rand}">${zeichen}</div></div>`,
  })
const ECKE = griff(44, 22, '#fff', '#101010')
const ECKE_GEWAEHLT = griff(44, 28, '#a81010', '#fff')
const MITTE = griff(36, 18, 'rgba(255,255,255,.85)', '#1d5fa8', '+')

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

/** Beim Öffnen der Bearbeitung einmal auf das Objekt zoomen (Platz für die Leiste oben) */
function ZumObjekt({ geometrie }: { geometrie: LageGeometrie }) {
  const map = useMap()
  const stand = useRef(geometrie)
  useEffect(() => {
    stand.current = geometrie
  }, [geometrie])
  useEffect(() => {
    // kurz warten: am Handy ändert die Karte beim Umschalten ihre Höhe
    const zeigen = (oben: number) =>
      window.setTimeout(() => {
        if (!map.getContainer().isConnected) return
        map.invalidateSize()
        const g = stand.current
        const rand = { paddingTopLeft: L.point(30, oben), paddingBottomRight: L.point(30, 30), animate: false }
        // Punkte: Zoom behalten und nur ins Bild schieben
        if (g.typ === 'punkt') map.panInside(paar(g), rand)
        else map.fitBounds(L.latLngBounds(g.punkte.map(paar)), { ...rand, maxZoom: 18 })
      }, 150)
    const t = zeigen(190)
    return () => {
      window.clearTimeout(t)
      // nach dem Schließen das Objekt wieder ganz zeigen
      zeigen(30)
    }
  }, [map])
  return null
}

function Bearbeitung({ form, onForm }: { form: FormBearbeitung; onForm: (teil: Partial<FormBearbeitung>) => void }) {
  const g = form.geometrie
  const lage = (e: L.LeafletEvent): GeoPunkt => {
    const p = (e.target as L.Marker).getLatLng().wrap()
    return { lat: p.lat, lng: p.lng }
  }
  if (g.typ === 'punkt') {
    const ziehen = (e: L.LeafletEvent) => onForm({ geometrie: { typ: 'punkt', ...lage(e) } })
    return (
      <Marker position={paar(g)} icon={punktIcon(form.objekt.art, form.objekt.symbol, form.objekt.farbe)} draggable autoPan zIndexOffset={2000} eventHandlers={{ drag: ziehen, dragend: ziehen }}>
        <Tooltip direction="top" offset={[0, -18]}>
          {form.objekt.name}
        </Tooltip>
      </Marker>
    )
  }
  const farbe = objektFarbe(form.objekt)
  return (
    <>
      <Polygon positions={g.punkte.map(paar)} interactive={false} pathOptions={{ color: farbe, fillColor: farbe, weight: 3, fillOpacity: 0.15, dashArray: '6 6' }} />
      {g.punkte.length < MAX_POLYGON_PUNKTE &&
        g.punkte.map((_, i) => (
          <Marker
            key={`m${i}`}
            position={paar(kantenMitte(g.punkte, i))}
            icon={MITTE}
            zIndexOffset={1500}
            title={`Punkt nach Ecke ${i + 1} einfügen`}
            eventHandlers={{ click: () => onForm({ geometrie: { typ: 'polygon', punkte: punktEinfuegen(g.punkte, i) }, auswahl: i + 1 }) }}
          />
        ))}
      {g.punkte.map((p, i) => {
        const ziehen = (e: L.LeafletEvent) => onForm({ geometrie: { typ: 'polygon', punkte: punktVerschieben(g.punkte, i, lage(e)) } })
        return (
          <Marker
            key={`e${i}`}
            position={paar(p)}
            icon={form.auswahl === i ? ECKE_GEWAEHLT : ECKE}
            draggable
            autoPan
            zIndexOffset={2000}
            title={`Eckpunkt ${i + 1}`}
            eventHandlers={{ click: () => onForm({ auswahl: i }), drag: ziehen, dragend: ziehen }}
          />
        )
      })}
    </>
  )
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

/** Vorschau eines per Koordinaten eingegebenen Punkts: Karte dorthin, unterhalb der Eingabeleiste */
function VorschauPunkt({ punkt }: { punkt: GeoPunkt }) {
  const map = useMap()
  const { lat, lng } = punkt
  useEffect(() => {
    // kurz warten, damit beim Tippen nicht jede Ziffer die Karte bewegt
    const t = window.setTimeout(() => {
      map.invalidateSize()
      const leiste = map.getContainer().parentElement?.querySelector<HTMLElement>('[data-kartenleiste]')
      const verdeckt = Math.min(leiste?.offsetHeight ?? 0, map.getSize().y - 80)
      const zoom = Math.max(map.getZoom(), 15)
      const mitte = map.unproject(map.project([lat, lng], zoom).subtract([0, verdeckt / 2]), zoom)
      map.setView(mitte, zoom, { animate: false })
    }, 500)
    return () => window.clearTimeout(t)
  }, [map, lat, lng])
  return <Marker position={[lat, lng]} icon={ECKE_GEWAEHLT} interactive={false} keyboard={false} zIndexOffset={3000} />
}

/** Gerade per Koordinaten angelegten/verschobenen Punkt ins Bild holen (die Karte ändert dabei am Handy ihre Höhe) */
function ZumPunkt({ punkt }: { punkt: GeoPunkt }) {
  const map = useMap()
  useEffect(() => {
    const t = window.setTimeout(() => {
      map.invalidateSize()
      map.setView(paar(punkt), Math.max(map.getZoom(), 15), { animate: false })
    }, 200)
    return () => window.clearTimeout(t)
  }, [map, punkt])
  return null
}

/** Kleine Karte im Bearbeiten-Dialog, die der eingegebenen Position folgt */
export function PunktVorschau({
  punkt,
  art,
  symbol,
  farbe,
  team,
}: {
  punkt: GeoPunkt
  art: LageObjektArt
  symbol?: LageSymbol
  farbe?: string
  /** Vorschau einer Teamposition */
  team?: Pick<LageTeam, 'status' | 'extern'>
}) {
  return (
    <div className="relative isolate z-0 h-44 shrink-0 overflow-hidden rounded-md border border-linie" data-testid="punktvorschau">
      <MapContainer center={paar(punkt)} zoom={15} scrollWheelZoom={false} className="h-full w-full">
        <OsmKacheln />
        <GroesseBeobachten />
        <Folgen punkt={punkt} />
        <Marker position={paar(punkt)} icon={team ? teamIcon(team) : punktIcon(art, symbol, farbe)} interactive={false} keyboard={false} />
      </MapContainer>
    </div>
  )
}

function Folgen({ punkt }: { punkt: GeoPunkt }) {
  const map = useMap()
  const { lat, lng } = punkt
  useEffect(() => {
    map.setView([lat, lng], map.getZoom(), { animate: false })
  }, [map, lat, lng])
  return null
}

/** Ziehbarer Marker im Modus „Position ändern“ (ein Tippen auf die Karte versetzt ihn ebenfalls) */
function TeamZiehen({ team, punkt, onPunkt }: { team: LageTeam; punkt: GeoPunkt; onPunkt: (p: GeoPunkt) => void }) {
  const ziehen = (e: L.LeafletEvent) => {
    const p = (e.target as L.Marker).getLatLng().wrap()
    onPunkt({ lat: p.lat, lng: p.lng })
  }
  return (
    <Marker position={paar(punkt)} icon={teamIcon(team)} draggable autoPan zIndexOffset={2000} eventHandlers={{ drag: ziehen, dragend: ziehen }}>
      <Tooltip direction="top" offset={[0, -18]}>
        {team.teamName}
      </Tooltip>
    </Marker>
  )
}

export function LageKarte({
  mitte,
  objekte,
  teams,
  modus,
  entwurf,
  eigene,
  vorschau,
  zeigen,
  form,
  onForm,
  onPunkt,
  onObjekt,
  beschriftung,
  teamZug,
  onTeam,
}: {
  mitte?: GeoPunkt
  objekte: LageObjekt[]
  teams: LageTeam[]
  modus: KartenModus
  /** Eckpunkte des Gebiets, das gerade gezeichnet wird */
  entwurf: GeoPunkt[]
  eigene?: GeoPunkt
  /** neuer Punkt aus der Koordinateneingabe, noch nicht gespeichert */
  vorschau?: GeoPunkt
  /** Punkt, auf den die Karte nach dem Speichern zentriert wird */
  zeigen?: GeoPunkt
  /** im Modus 'form' */
  form?: FormBearbeitung
  onForm: (teil: Partial<FormBearbeitung>) => void
  onPunkt: (p: GeoPunkt) => void
  onObjekt: (o: LageObjekt) => void
  /** Namen dauerhaft anzeigen (sonst nur bei Berührung/Maus) */
  beschriftung: boolean
  /** im Modus 'team': Team, dessen Position gerade geändert wird */
  teamZug?: { team: LageTeam; punkt?: GeoPunkt }
  onTeam: (t: LageTeam) => void
}) {
  const sichtbar = useMemo(() => objekte.filter(darstellbar), [objekte])
  const formAktiv = modus === 'form' ? form : undefined
  const zug = modus === 'team' ? teamZug : undefined
  const teamsMitPosition = teams.filter((t) => t.status !== 'abgemeldet' && punktGueltig(t.position) && t.einsatzId !== zug?.team.einsatzId)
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
      <Klicks aktiv={modus === 'gebiet' || modus === 'punkt' || modus === 'team'} onKlick={onPunkt} />
      <Ausschnitt mitte={mitte} punkte={alle} />
      {sichtbar.map((o) => {
        if (o.id === formAktiv?.objekt.id) return null
        const g = o.geometrie
        // im Zeichenmodus nicht anklickbar, damit Tippen Punkte setzt (Neuaufbau über key)
        const key = `${o.id}-${bearbeiten}-${beschriftung}`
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
              <Tooltip permanent={beschriftung} sticky={!beschriftung} direction="center">
                {o.name}
              </Tooltip>
            </Polygon>
          )
        }
        return (
          <Marker key={key} position={paar(g)} icon={punktIcon(o.art, o.symbol, o.farbe)} interactive={!bearbeiten}
            eventHandlers={events}
            keyboard={!bearbeiten}
            // Befunde entstehen am Standort des Teams – nicht vom Team-Marker verdecken lassen
            zIndexOffset={o.art === 'befund' ? 1000 : 0}
          >
            <Tooltip permanent={beschriftung} direction="top" offset={o.art === 'befund' ? [17, -34] : [0, -18]}>
              {o.name}
            </Tooltip>
          </Marker>
        )
      })}
      {teamsMitPosition.map((t) => (
        <Marker
          key={`${t.einsatzId}-${bearbeiten}-${beschriftung}`}
          position={paar(t.position!)}
          icon={teamIcon(t)}
          interactive={!bearbeiten}
          keyboard={!bearbeiten}
          zIndexOffset={500}
          eventHandlers={{ click: () => onTeam(t) }}
        >
          <Tooltip permanent={beschriftung} direction="bottom" offset={[0, 16]}>
            {t.teamName} · {TEAM_STATUS_LABEL[t.status]}
          </Tooltip>
        </Marker>
      ))}
      {zug?.punkt && <TeamZiehen team={zug.team} punkt={zug.punkt} onPunkt={onPunkt} />}
      {eigene && <CircleMarker center={paar(eigene)} radius={6} interactive={false} pathOptions={{ color: '#fff', weight: 3, fillColor: '#1f7a3a', fillOpacity: 1 }} />}
      {modus === 'punkt' && vorschau && <VorschauPunkt punkt={vorschau} />}
      {zeigen && <ZumPunkt punkt={zeigen} />}
      {formAktiv && (
        <>
          <ZumObjekt key={formAktiv.objekt.id} geometrie={formAktiv.geometrie} />
          <Bearbeitung form={formAktiv} onForm={onForm} />
        </>
      )}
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
