import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Einsatz, Geraet } from '../../db/types'
import { Badge, Card, cx } from '../../components/ui'
import { formatStunden, dauerMinuten } from '../../lib/calc'
import { fmtDatumZeit } from '../../lib/format'
import { ART_LABEL, formatLaufzeit, laufenderFlug, STATUS_FARBE, STATUS_LABEL } from '../einsatz/logic/einsatz'
import { einsatzGeraeteNamen, einsatzPilotenNamen, einsatzSchritte } from './logik'

/** Tickende Flug-Uhr; der Timer existiert nur, solange diese Komponente (= ein Flug läuft) gemountet ist */
function FlugUhr({ start }: { start: string }) {
  const [jetzt, setJetzt] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setJetzt(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="rounded-md bg-rot-100 px-3 py-2 text-center text-rot-700 sm:w-40" role="timer" aria-label="Laufzeit des Flugs">
      <div className="text-[11px] font-bold tracking-wider">FLUG LÄUFT</div>
      <div className="text-2xl font-bold tabular-nums">{formatLaufzeit((jetzt - new Date(start).getTime()) / 1000)}</div>
    </div>
  )
}

function Schrittleiste({ status }: { status: Einsatz['status'] }) {
  return (
    <ol className="mt-2 flex flex-wrap gap-1.5" aria-label="Schritte">
      {einsatzSchritte(status).map((s) => (
        <li
          key={s.name}
          aria-current={s.zustand === 'aktuell' ? 'step' : undefined}
          className={cx(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold',
            s.zustand === 'aktuell' && 'bg-rot-700 text-white',
            s.zustand === 'erledigt' && 'bg-ok-bg text-ok',
            s.zustand === 'offen' && 'bg-gray-100 text-gray-600',
          )}
        >
          {s.zustand === 'erledigt' && <Check size={12} strokeWidth={3} aria-label="erledigt" />}
          {s.name}
        </li>
      ))}
    </ol>
  )
}

function Zeile({ e, geraete }: { e: Einsatz; geraete: Geraet[] }) {
  const flug = laufenderFlug(e)
  const piloten = einsatzPilotenNamen(e)
  const geraet = einsatzGeraeteNamen(e, geraete)
  const minuten = e.fluege.reduce((s, f) => s + dauerMinuten(f.start, f.landung), 0)
  return (
    <li className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:gap-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="break-words text-base text-dunkel sm:text-lg">{e.fluggebiet || e.grund || 'Ohne Bezeichnung'}</strong>
          {flug ? (
            <span className="inline-flex items-center rounded-full bg-rot-700 px-2.5 py-0.5 text-xs font-bold text-white">Flug läuft</span>
          ) : (
            <Badge color={STATUS_FARBE[e.status]}>{STATUS_LABEL[e.status]}</Badge>
          )}
        </div>
        <div className="mt-0.5 text-sm text-gray-600">
          {ART_LABEL[e.art]} · Beginn {fmtDatumZeit(e.datum)} · {e.fluege.length} {e.fluege.length === 1 ? 'Flug' : 'Flüge'}
          {minuten > 0 && ` · ${formatStunden(minuten)} bisher`}
        </div>
        <Schrittleiste status={e.status} />
      </div>
      <div className="text-sm lg:w-52">
        <div className="text-gray-600">{piloten.length > 1 ? 'Piloten' : 'Pilot'}</div>
        <div className="font-bold text-dunkel">{piloten.length ? piloten.join(', ') : 'nicht festgelegt'}</div>
        {geraet.length > 0 && <div className="text-gray-600">{geraet.join(', ')}{flug && ` · Flug ${flug.nr}`}</div>}
      </div>
      {flug && <FlugUhr start={flug.start} />}
      <Link
        to={`/einsaetze/${e.id}`}
        className="inline-flex min-h-11 items-center justify-center rounded-md bg-rot-700 px-5 font-bold text-white hover:bg-rot-800 active:bg-rot-900 lg:min-w-28"
      >
        Öffnen
        <span className="sr-only">: {e.fluggebiet || e.grund || 'Einsatz'}</span>
      </Link>
    </li>
  )
}

export function LaufendeEinsaetze({ einsaetze, geraete }: { einsaetze: Einsatz[]; geraete: Geraet[] }) {
  return (
    <Card
      title={`Laufende Einsätze${einsaetze.length ? ` (${einsaetze.length})` : ''}`}
      className={einsaetze.length ? 'border-l-[6px] border-l-rot-700' : undefined}
      actions={
        <Link to="/einsaetze" className="inline-flex min-h-11 items-center text-sm font-bold text-rot-700">
          Alle Einsätze
        </Link>
      }
    >
      {einsaetze.length === 0 ? (
        <p className="text-sm text-gray-600">Kein laufender Einsatz</p>
      ) : (
        <ul className="-m-4 divide-y divide-linie">
          {einsaetze.map((e) => (
            <Zeile key={e.id} e={e} geraete={geraete} />
          ))}
        </ul>
      )}
    </Card>
  )
}
