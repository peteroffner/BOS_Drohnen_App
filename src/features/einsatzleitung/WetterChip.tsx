import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, LocateFixed, Sun, TriangleAlert, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { cx, Modal } from '../../components/ui'
import type { GeoPunkt, LageObjekt } from '../../db/types'
import { fmtDatumZeit } from '../../lib/format'
import type { LageTeam } from './logik'
import { ampel, himmelsrichtung, kmh, ORT_LABEL, ortBestimmen, wetterArt, type Ampel, type WetterArt } from './wetter'
import { useWetter } from './wetterHook'

const SYMBOL: Record<WetterArt, LucideIcon> = {
  klar: Sun,
  wolken: Cloud,
  nebel: CloudFog,
  regen: CloudRain,
  schnee: CloudSnow,
  gewitter: CloudLightning,
  unbekannt: Cloud,
}

const STUFE: Record<Ampel, string> = {
  ok: 'hover:bg-white/10',
  warn: 'bg-warn-bg text-warn',
  fehler: 'bg-fehler-bg text-fehler',
}

const PRUEFEN = 'Drohnenbetrieb prüfen'
const zahl = (n: number) => n.toLocaleString('de-AT', { maximumFractionDigits: 1 })

/** Pfeil zeigt, wohin der Wind weht; `richtung` ist die Herkunft */
function Pfeil({ richtung }: { richtung: number }) {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"
      style={{ transform: `rotate(${(richtung + 180) % 360}deg)` }} data-testid="windpfeil">
      <path d="M12 21V3M5 10l7-7 7 7" />
    </svg>
  )
}

export function WetterChip({ mittelpunkt, teams, objekte }: { mittelpunkt?: GeoPunkt; teams: LageTeam[]; objekte: LageObjekt[] }) {
  const [geraet, setGeraet] = useState<GeoPunkt>()
  const [standortFehler, setStandortFehler] = useState('')
  const [sucht, setSucht] = useState(false)
  const [offen, setOffen] = useState(false)
  const ort = ortBestimmen(mittelpunkt, teams, objekte, geraet)
  const stand = useWetter(ort)

  // Standortabfrage ausschließlich auf Klick
  const standortVerwenden = () => {
    if (!('geolocation' in navigator)) return setStandortFehler('Standortbestimmung nicht verfügbar')
    setSucht(true)
    setStandortFehler('')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setSucht(false)
        setGeraet({ lat: p.coords.latitude, lng: p.coords.longitude })
      },
      () => {
        setSucht(false)
        setStandortFehler('Standort nicht freigegeben')
      },
      { timeout: 10_000, maximumAge: 5 * 60_000 },
    )
  }

  // am Handy eigene Zeile unter Dauer und Einsatzleiter
  const rahmen = 'min-w-0 border-white/20 max-sm:order-1 max-sm:w-full sm:border-l sm:pl-3'

  if (!ort)
    return (
      <div className={rahmen} data-testid="wetter">
        <button type="button" disabled={sucht} onClick={standortVerwenden} className="flex min-h-11 items-center gap-2 rounded-md px-1 text-left text-sm font-bold underline">
          <LocateFixed size={18} aria-hidden className="shrink-0" />
          Standort verwenden
        </button>
        <div className="text-xs text-gray-300" role="status">
          {standortFehler || (sucht ? 'Standort wird bestimmt …' : 'für die Wetteranzeige')}
        </div>
      </div>
    )

  const w = stand?.wetter
  if (!w)
    return (
      <div className={cx(rahmen, 'text-xs text-gray-300')} data-testid="wetter" role="status">
        <div>{stand?.fehler ? 'Wetter nicht verfügbar' : 'Wetter wird geladen …'}</div>
        <div>{ORT_LABEL[ort.quelle]}</div>
      </div>
    )

  const stufe = ampel(w)
  const { art, text } = wetterArt(w.code)
  const Symbol = SYMBOL[art]
  const richtung = himmelsrichtung(w.richtung)
  const sicht = w.sicht === undefined ? '–' : `${zahl(w.sicht / 1000)} km`
  const veraltet = stand.fehler

  return (
    <div className={rahmen} data-testid="wetter">
      <button
        type="button"
        onClick={() => setOffen(true)}
        aria-haspopup="dialog"
        title={`${stufe === 'ok' ? 'Wetter' : PRUEFEN} – Ort: ${ORT_LABEL[ort.quelle]}`}
        data-stufe={stufe}
        className={cx('block min-h-11 max-w-full rounded-md px-2 py-0.5 text-left', STUFE[stufe])}
      >
        <span className="flex flex-wrap items-center gap-x-1.5 text-sm font-bold tabular-nums sm:text-base">
          {stufe !== 'ok' && <TriangleAlert size={16} aria-label={PRUEFEN} className="shrink-0" />}
          <span className="whitespace-nowrap">Wind {zahl(w.wind)} m/s</span>
          <span className="whitespace-nowrap font-normal max-sm:hidden">({kmh(w.wind)} km/h)</span>
          <Pfeil richtung={w.richtung} />
          <span>{richtung}</span>
          <span className="whitespace-nowrap">Böen {zahl(w.boeen)}</span>
        </span>
        <span className="flex flex-wrap items-center gap-x-1.5 text-xs">
          <Symbol size={14} aria-hidden className="shrink-0" />
          <span>{text}</span>
          <span className="whitespace-nowrap">{zahl(w.temperatur)} °C</span>
          <span className="whitespace-nowrap max-sm:hidden">{zahl(w.niederschlag)} mm</span>
          <span className="whitespace-nowrap max-sm:hidden">Sicht {sicht}</span>
          <span className="whitespace-nowrap">· {ORT_LABEL[ort.quelle]}</span>
        </span>
        {veraltet && <span className="block text-xs font-bold">Wetter nicht verfügbar – Stand {fmtDatumZeit(new Date(w.zeit).toISOString())}</span>}
      </button>

      <div className="text-anthrazit">
        <Modal open={offen} onClose={() => setOffen(false)} title="Wetter">
          {veraltet && (
            <p role="alert" className="mb-3 rounded-md bg-warn-bg px-3 py-2 text-sm font-semibold text-warn">
              Wetter nicht verfügbar – angezeigt wird der letzte Stand.
            </p>
          )}
          {stufe !== 'ok' && (
            <p className={cx('mb-3 flex items-center gap-2 rounded-md px-3 py-2 font-bold', STUFE[stufe])}>
              <TriangleAlert size={18} aria-hidden />
              {PRUEFEN}
            </p>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm [&_dd]:font-semibold">
            <dt>Wetter</dt>
            <dd>{text}</dd>
            <dt>Wind (10 m Höhe)</dt>
            <dd>
              {zahl(w.wind)} m/s ({kmh(w.wind)} km/h)
            </dd>
            <dt>Böen</dt>
            <dd>
              {zahl(w.boeen)} m/s ({kmh(w.boeen)} km/h)
            </dd>
            <dt>Windrichtung</dt>
            <dd>
              aus {richtung} ({Math.round(w.richtung)}°), Pfeil zeigt wohin er weht
            </dd>
            <dt>Temperatur</dt>
            <dd>{zahl(w.temperatur)} °C</dd>
            <dt>Niederschlag</dt>
            <dd>{zahl(w.niederschlag)} mm</dd>
            <dt>Sicht</dt>
            <dd>{sicht}</dd>
            <dt>Ort</dt>
            <dd>
              {ORT_LABEL[ort.quelle]} (ca. {ort.lat.toFixed(2)}, {ort.lng.toFixed(2)})
            </dd>
            <dt>Zeitpunkt</dt>
            <dd>{fmtDatumZeit(new Date(w.zeit).toISOString())}</dd>
          </dl>
          <p className="mt-3 text-sm">
            Modellwerte, keine Messung vor Ort. Maßgeblich sind die Limits des Drohnenherstellers und die Einschätzung des Piloten.
          </p>
          <p className="mt-2 text-xs">
            Quelle:{' '}
            <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="font-semibold text-rot-700 underline">
              Open-Meteo.com
            </a>{' '}
            (CC BY 4.0)
          </p>
        </Modal>
      </div>
    </div>
  )
}
