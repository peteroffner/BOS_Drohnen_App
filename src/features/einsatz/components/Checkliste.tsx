import { CheckCircle2, Circle, CloudSun, ExternalLink, Plus, ShieldAlert, TriangleAlert } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { db } from '../../../db/db'
import type { ChecklistAntwort, ChecklistItem, ChecklistSektion, Einsatz } from '../../../db/types'
import { Badge, Button, Card, Checkbox, cx, Segmented } from '../../../components/ui'
import { fmtDatumZeit, fromLocalInput, toLocalInput } from '../../../lib/format'
import {
  DRONESPACE_URL,
  FUNK_FELDER,
  FUNK_ITEM_ID,
  funkgeraeteVorschlaege,
  gewaehlteOptionen,
  HILFSKRAEFTE_ITEM_ID,
  istDronespaceItem,
  istGruppe,
  itemErledigt,
  parseZahlAntwort,
  punktZustand,
  sektionFortschritt,
  WETTER_ITEM_ID,
  windyUrl,
  type PunktZustand,
} from '../logic/checkliste'
import { rolleName } from '../logic/einsatz'
import { AutoFeld } from './AutoFeld'

/** Einfärbung je Zustand: grün = erledigt, rot = Antwort bedeutet ein Problem, weiß = offen */
const ZUSTAND_KLASSE: Record<PunktZustand, string> = {
  offen: 'border-linie bg-white',
  ok: 'border-ok/40 bg-ok-bg',
  problem: 'border-fehler bg-fehler-bg',
}

interface Ctx {
  einsatz: Einsatz
  gesperrt: boolean
  onAntwort: (item: ChecklistItem, wert: ChecklistAntwort | undefined) => void
}

/** Generische Darstellung einer Checklisten-Sektion aus der Vorlage */
export function ChecklisteSektion({ sektion, ...ctx }: Ctx & { sektion: ChecklistSektion }) {
  const f = sektionFortschritt(sektion, ctx.einsatz.antworten)
  return (
    <Card
      title={sektion.titel}
      actions={<FortschrittBadge erledigt={f.erledigt} gesamt={f.gesamt} />}
    >
      {sektion.hinweis && <p className="mb-3 rounded-md bg-flaeche p-3 text-sm text-gray-700">{sektion.hinweis}</p>}
      <FortschrittBalken erledigt={f.erledigt} gesamt={f.gesamt} />
      <ol className="mt-3 flex flex-col gap-2">
        {sektion.items.map((it) => (
          <li key={it.id}>
            <ItemFeld item={it} {...ctx} />
          </li>
        ))}
      </ol>
    </Card>
  )
}

export function FortschrittBadge({ erledigt, gesamt }: { erledigt: number; gesamt: number }) {
  return (
    <Badge color={gesamt === 0 || erledigt === gesamt ? 'gruen' : erledigt === 0 ? 'grau' : 'gelb'}>
      {erledigt}/{gesamt} Pflichtpunkte
    </Badge>
  )
}

export function FortschrittBalken({ erledigt, gesamt }: { erledigt: number; gesamt: number }) {
  const p = gesamt === 0 ? 100 : Math.round((erledigt / gesamt) * 100)
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-flaeche" role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-all', p === 100 ? 'bg-ok' : 'bg-rot-700')} style={{ width: `${p}%` }} />
    </div>
  )
}

function ItemKopf({ item, erledigt, problem, uebersteuert }: { item: ChecklistItem; erledigt: boolean; problem?: boolean; uebersteuert?: boolean }) {
  return (
    <div className="flex items-start gap-2">
      {problem ? (
        <TriangleAlert size={20} className="mt-0.5 shrink-0 text-fehler" aria-label="Problem" />
      ) : item.pflicht || istGruppe(item) ? (
        erledigt ? (
          <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-ok" aria-label="erledigt" />
        ) : (
          <Circle size={20} className="mt-0.5 shrink-0 text-gray-400" aria-label="offen" />
        )
      ) : (
        <span className="w-5 shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <span className="font-semibold">
          {item.nr && <span className="mr-1 text-rot-700">{item.nr}.</span>}
          {item.label}
          {item.pflicht && <span className="text-rot-700"> *</span>}
        </span>
        {uebersteuert && (
          <span className="ml-2">
            <Badge color="gelb">
              <ShieldAlert size={12} /> übersteuert
            </Badge>
          </span>
        )}
        {item.hinweis && <p className="text-sm text-gray-600">{item.hinweis}</p>}
      </div>
    </div>
  )
}

/** Ein Checklisten-Punkt inkl. Unterpunkte und Folgefelder */
export function ItemFeld({ item, einsatz, gesperrt, onAntwort, unter, datalist }: Ctx & { item: ChecklistItem; unter?: boolean; datalist?: string }) {
  const erledigt = itemErledigt(item, einsatz.antworten)
  const zustand = punktZustand(item, einsatz.antworten)
  const uebersteuert = (einsatz.uebersteuerungen ?? []).some((u) => u.itemId === item.id) && !erledigt
  const wert = einsatz.antworten[item.id]
  const gruppe = istGruppe(item)
  const ctx = { einsatz, gesperrt, onAntwort }

  let feld: ReactNode = null
  if (item.typ === 'check' && !gruppe) {
    feld = (
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Checkbox
            checked={wert === true}
            disabled={gesperrt}
            onChange={(v) => onAntwort(item, v ? true : undefined)}
            label={
              <span className={cx(!unter && 'font-semibold')}>
                {item.nr && <span className="mr-1 text-rot-700">{item.nr}.</span>}
                {item.label}
                {item.pflicht && <span className="text-rot-700"> *</span>}
                {uebersteuert && (
                  <span className="ml-2">
                    <Badge color="gelb">übersteuert</Badge>
                  </span>
                )}
              </span>
            }
            hint={item.hinweis}
          />
        </div>
      </div>
    )
  } else {
    feld = (
      <>
        <ItemKopf item={item} erledigt={erledigt} problem={zustand === 'problem'} uebersteuert={uebersteuert} />
        {!gruppe && (
          <div className="mt-2 pl-7">
            <Eingabe item={item} wert={wert} gesperrt={gesperrt} onAntwort={onAntwort} datalist={datalist} />
          </div>
        )}
      </>
    )
  }

  const folge = gewaehlteOptionen(item, wert).flatMap((o) => o.folgeFelder ?? [])

  return (
    <div className={cx('rounded-md border transition-colors', unter ? 'px-2 py-1' : 'px-3 py-2', ZUSTAND_KLASSE[zustand])} data-zustand={zustand}>
      {feld}
      {item.id === WETTER_ITEM_ID && <WindyLink einsatz={einsatz} />}
      {item.id === HILFSKRAEFTE_ITEM_ID && <Hilfskraefte einsatz={einsatz} />}
      {istDronespaceItem(item) && (
        <div className="mt-1 flex flex-wrap items-center gap-2 pl-9">
          <a
            href={DRONESPACE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-linie bg-white px-4 font-semibold text-rot-700 hover:bg-flaeche"
          >
            <ExternalLink size={18} /> Dronespace öffnen
          </a>
          {einsatz.dronespaceGeprueft && <span className="text-sm text-ok">geprüft am {fmtDatumZeit(einsatz.dronespaceGeprueft)}</span>}
        </div>
      )}
      {(item.unterpunkte?.length || folge.length) ? (
        <div className={cx('mt-2 flex flex-col gap-2 border-l-4 border-linie pl-3', item.typ === 'check' && !gruppe ? 'ml-3' : 'ml-7')}>
          {item.id === FUNK_ITEM_ID ? (
            <FunkFelder item={item} {...ctx} />
          ) : (
            item.unterpunkte?.map((u) => <ItemFeld key={u.id} item={u} unter {...ctx} />)
          )}
          {folge.map((u) => (
            <ItemFeld key={u.id} item={u} unter {...ctx} />
          ))}
        </div>
      ) : null}
    </div>
  )
}

function Eingabe({
  item,
  wert,
  gesperrt,
  onAntwort,
  datalist,
}: {
  item: ChecklistItem
  wert: ChecklistAntwort | undefined
  gesperrt: boolean
  onAntwort: Ctx['onAntwort']
  datalist?: string
}) {
  const aria = item.label
  switch (item.typ) {
    case 'text':
      return <AutoFeld wert={typeof wert === 'string' ? wert : ''} speichern={(v) => onAntwort(item, v.trim() ? v : undefined)} disabled={gesperrt} ariaLabel={aria} list={datalist} />
    case 'zahl':
      return (
        <AutoFeld
          className="max-w-xs"
          wert={typeof wert === 'number' ? String(wert).replace('.', ',') : ''}
          speichern={(v) => onAntwort(item, parseZahlAntwort(v))}
          disabled={gesperrt}
          inputMode="decimal"
          einheit={item.einheit}
          ariaLabel={aria}
        />
      )
    case 'zeit':
      return (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="datetime-local"
            aria-label={aria}
            className="input max-w-xs"
            value={typeof wert === 'string' ? toLocalInput(wert) : ''}
            disabled={gesperrt}
            onChange={(e) => onAntwort(item, fromLocalInput(e.target.value))}
          />
          <Button variant="secondary" disabled={gesperrt} onClick={() => onAntwort(item, new Date().toISOString())}>
            Jetzt
          </Button>
        </div>
      )
    case 'janein':
      return (
        <Segmented
          value={wert === 'ja' || wert === 'nein' ? wert : undefined}
          options={[
            { value: 'ja', label: 'ja' },
            { value: 'nein', label: 'nein' },
          ]}
          onChange={(v) => onAntwort(item, v)}
          disabled={gesperrt}
        />
      )
    case 'auswahl':
      return (
        <div role="radiogroup" aria-label={aria} className="flex flex-col gap-2">
          {(item.optionen ?? []).map((o) => {
            const an = wert === o.id
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={an}
                disabled={gesperrt}
                onClick={() => onAntwort(item, an ? undefined : o.id)}
                className={cx(
                  'flex min-h-11 items-center gap-3 rounded-md border px-3 py-2 text-left text-base transition-colors disabled:cursor-not-allowed',
                  an ? (o.erzeugtMangel ? 'border-fehler bg-fehler-bg font-semibold text-fehler' : 'border-ok bg-white font-semibold') : 'border-linie bg-white hover:bg-flaeche',
                )}
              >
                <span
                  className={cx(
                    'h-5 w-5 shrink-0 rounded-full border-2',
                    an ? (o.erzeugtMangel ? 'border-fehler bg-fehler' : 'border-ok bg-ok') + ' shadow-[inset_0_0_0_3px_white]' : 'border-gray-400',
                  )}
                />
                <span className="min-w-0">
                  {o.label}
                  {o.erzeugtMangel && an && <span className="block text-xs font-normal">→ Mangel wird am Gerät eingetragen</span>}
                </span>
              </button>
            )
          })}
        </div>
      )
    case 'mehrfach': {
      const ids = Array.isArray(wert) ? wert : []
      return (
        <div className="flex flex-col">
          {(item.optionen ?? []).map((o) => (
            <Checkbox
              key={o.id}
              label={o.label}
              checked={ids.includes(o.id)}
              disabled={gesperrt}
              onChange={(v) => {
                const neu = v ? [...ids, o.id] : ids.filter((x) => x !== o.id)
                onAntwort(item, neu.length ? neu : undefined)
              }}
            />
          ))}
        </div>
      )
    }
    default:
      return null
  }
}

const linkKlasse = 'inline-flex min-h-11 items-center gap-2 rounded-md border border-linie bg-white px-4 font-semibold text-rot-700 hover:bg-flaeche'

/** 2.4: Wetter in Windy öffnen – Einsatzposition, sonst aktuelle Geräteposition, sonst ohne Koordinaten */
function WindyLink({ einsatz }: { einsatz: Einsatz }) {
  const pos = einsatz.position
  const oeffnen = () => {
    // Fenster sofort öffnen (sonst blockiert der Popup-Blocker nach der Standortabfrage)
    const w = window.open('about:blank', '_blank')
    if (!w) return
    w.opener = null
    const ziel = (url: string) => {
      w.location.href = url
    }
    if (!('geolocation' in navigator)) return ziel(windyUrl())
    navigator.geolocation.getCurrentPosition(
      (p) => ziel(windyUrl({ lat: p.coords.latitude, lng: p.coords.longitude })),
      () => ziel(windyUrl()),
      { timeout: 8000, maximumAge: 300000 },
    )
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 pl-7">
      {pos ? (
        <a href={windyUrl(pos)} target="_blank" rel="noopener noreferrer" className={linkKlasse}>
          <CloudSun size={18} /> Wetter in Windy öffnen
        </a>
      ) : (
        <button type="button" onClick={oeffnen} className={linkKlasse}>
          <CloudSun size={18} /> Wetter in Windy öffnen
        </button>
      )}
      <span className="text-xs text-gray-600">{pos ? 'für die Einsatzposition' : 'für den aktuellen Standort'}</span>
    </div>
  )
}

/** 2.13: Hilfskräfte kommen aus den Einsatzdaten (Luftraumbeobachter / Hilfskräfte) */
function Hilfskraefte({ einsatz }: { einsatz: Einsatz }) {
  const namen = (einsatz.rollen.luftraumbeobachter ?? []).map(rolleName).filter(Boolean)
  return (
    <div className="mt-1 pl-9 text-sm">
      {namen.length > 0 ? (
        <p>
          <span className="text-gray-600">Laut Einsatzdaten: </span>
          <b>{namen.join(', ')}</b>{' '}
          <Link to={{ search: '?schritt=1' }} onClick={() => window.scrollTo({ top: 0 })} className="font-semibold text-rot-700 underline">
            ändern
          </Link>
        </p>
      ) : (
        <p>
          <span className="text-gray-600">keine eingetragen – </span>
          <Link to={{ search: '?schritt=1' }} onClick={() => window.scrollTo({ top: 0 })} className="font-semibold text-rot-700 underline">
            in den Einsatzdaten ergänzen
          </Link>
        </p>
      )}
    </div>
  )
}

/** 2.7: Funkgeräte – Feld 1 immer, Feld 2/3 auf Wunsch; Vorschläge aus früheren Einsätzen der Organisation */
function FunkFelder({ item, ...ctx }: Ctx & { item: ChecklistItem }) {
  const listId = useId()
  const orgId = ctx.einsatz.orgId
  const vorschlaege = useLiveQuery(async () => funkgeraeteVorschlaege(await db.einsaetze.where('orgId').equals(orgId).toArray()), [orgId]) ?? []
  const unter = item.unterpunkte ?? []
  const belegt = unter.reduce((n, u, i) => (FUNK_FELDER.includes(u.id) && ctx.einsatz.antworten[u.id] !== undefined ? i + 1 : n), 0)
  const [anzahl, setAnzahl] = useState(1)
  const sichtbar = Math.max(1, anzahl, belegt)
  return (
    <>
      <datalist id={listId}>
        {vorschlaege.map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      {unter.slice(0, sichtbar).map((u) => (
        <ItemFeld key={u.id} item={u} unter datalist={listId} {...ctx} />
      ))}
      {sichtbar < unter.length && !ctx.gesperrt && (
        <div>
          <Button variant="ghost" size="sm" icon={<Plus size={16} />} onClick={() => setAnzahl(sichtbar + 1)}>
            weiteres Funkgerät
          </Button>
        </div>
      )}
    </>
  )
}
