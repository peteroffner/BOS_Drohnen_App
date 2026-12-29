import { Columns3, Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { EinsatzArt } from '../../db/types'
import { Badge, Button, Checkbox, cx, Modal } from '../../components/ui'
import { formatStunden } from '../../lib/calc'
import { fmtDatum, fmtZeit } from '../../lib/format'
import type { flugbuchSumme, FlugbuchZeile } from './flugbuch'
import {
  autoBreite,
  BREITE_MAX,
  BREITE_MIN,
  ladeEinstellung,
  mitBreite,
  mitSichtbarkeit,
  ohneBreite,
  speichereEinstellung,
  SPALTEN,
  STANDARD,
  type SpaltenDef,
  type SpaltenEinstellung,
  type SpaltenId,
} from './spalten'

const ART_KURZ: Record<EinsatzArt, string> = { einsatz: 'Einsatz', training: 'Ausbildung', checkflug: 'Checkflug' }
const SCHRITT = 20

/** Textinhalt je Spalte – für Anzeige, Tooltip und die automatische Breite */
const TEXT: Record<SpaltenId, (z: FlugbuchZeile) => string> = {
  nr: (z) => String(z.lfdNr),
  datum: (z) => fmtDatum(z.start),
  pilot: (z) => z.pilot,
  geraet: (z) => z.geraet,
  einsatzort: (z) => z.einsatzort,
  startpunkt: (z) => z.startpunkt,
  start: (z) => fmtZeit(z.start),
  landung: (z) => (z.landung ? fmtZeit(z.landung) : 'läuft'),
  dauer: (z) => (z.landung ? `${z.minuten} min` : ''),
  durchfuehrung: (z) => z.einsatz.flugart ?? '',
  payload: (z) => z.einsatz.payload ?? '',
  art: (z) => ART_KURZ[z.art],
  beschreibung: (z) => z.beschreibung,
  einsatzleiter: (z) => z.einsatzleiter,
  unfall: (z) => (z.einsatz.unfall ? 'ja' : 'nein'),
  bemerkungen: (z) => z.bemerkung,
}

function zelle(id: SpaltenId, z: FlugbuchZeile): ReactNode {
  switch (id) {
    case 'nr':
      return (
        <Link to={`/einsaetze/${z.einsatz.id}`} onClick={(e) => e.stopPropagation()} className="font-bold text-rot-700">
          {z.lfdNr}
        </Link>
      )
    case 'pilot':
      return (
        <>
          {z.pilot}
          {z.pilotwechsel && (
            <span className="block text-xs text-gray-600" data-testid="flugbuch-pilotwechsel">
              {z.pilotwechsel}
            </span>
          )}
        </>
      )
    case 'landung':
      return z.landung ? fmtZeit(z.landung) : <Badge color="rot">läuft</Badge>
    case 'unfall':
      return z.einsatz.unfall ? <Badge color="rot">ja</Badge> : 'nein'
    default:
      return TEXT[id](z)
  }
}

/** Zustand der Spalteneinstellung; gespeichert wird je Gerät. */
function useSpalten() {
  const [einstellung, setEinstellung] = useState(ladeEinstellung)
  const aendern = (e: SpaltenEinstellung, speichern = true) => {
    setEinstellung(e)
    if (speichern) speichereEinstellung(e)
  }
  return [einstellung, aendern] as const
}

/** Anfasser am rechten Rand des Spaltenkopfs: ziehen, Doppelklick = automatisch, Pfeiltasten. */
function Griff({ label, breite, onBreite, onEnde, onAuto }: { label: string; breite: number; onBreite: (px: number) => void; onEnde: () => void; onAuto: () => void }) {
  const start = useRef<{ x: number; breite: number } | null>(null)
  const ende = () => {
    if (!start.current) return
    start.current = null
    onEnde()
  }
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label={`Breite der Spalte ${label}`}
      aria-valuenow={breite}
      aria-valuemin={BREITE_MIN}
      aria-valuemax={BREITE_MAX}
      tabIndex={0}
      title="Ziehen: Breite ändern · Doppelklick: automatisch"
      className="group absolute inset-y-0 right-0 z-10 flex w-3 cursor-col-resize touch-none select-none justify-end focus-visible:bg-rot-100 pointer-coarse:w-11"
      onPointerDown={(e: PointerEvent<HTMLSpanElement>) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = { x: e.clientX, breite }
      }}
      onPointerMove={(e) => {
        const s = start.current
        // erst ab 3 px, damit Antippen/Doppelklick nichts verstellt
        if (s && Math.abs(e.clientX - s.x) >= 3) onBreite(s.breite + e.clientX - s.x)
      }}
      onPointerUp={ende}
      onPointerCancel={ende}
      onDoubleClick={onAuto}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        onBreite(breite + (e.key === 'ArrowLeft' ? -SCHRITT : SCHRITT))
        onEnde()
      }}
    >
      <span aria-hidden className="my-1.5 w-0.5 rounded bg-gray-300 group-hover:bg-rot-700" />
    </span>
  )
}

export function FlugbuchTabelle({ zeilen, alle, summe }: { zeilen: FlugbuchZeile[]; alle: FlugbuchZeile[]; summe: ReturnType<typeof flugbuchSumme> }) {
  const nav = useNavigate()
  const [einstellung, aendern] = useSpalten()
  const [menu, setMenu] = useState(false)
  // beim Ziehen: aktueller Stand, ohne bei jeder Bewegung zu speichern
  const aktuell = useRef(einstellung)
  useEffect(() => {
    aktuell.current = einstellung
  }, [einstellung])
  const setze = (e: SpaltenEinstellung, speichern = true) => {
    aktuell.current = e
    aendern(e, speichern)
  }

  // automatische Breite aus allen Flügen, damit sie beim Filtern nicht springt
  const breite = (s: SpaltenDef) => einstellung.breiten[s.id] ?? autoBreite(s, alle.map(TEXT[s.id]))
  const sichtbar = SPALTEN.filter((s) => !einstellung.ausgeblendet.includes(s.id))
  const breiten = sichtbar.map(breite)
  const gesamt = breiten.reduce((a, b) => a + b, 0)
  const dauer = sichtbar.findIndex((s) => s.id === 'dauer')
  const summeText = `Summe: ${summe.fluege} ${summe.fluege === 1 ? 'Flug' : 'Flüge'}`

  return (
    <div className="hidden md:block">
      <div className="mb-2 flex justify-end">
        <Button size="sm" variant="secondary" className="pointer-coarse:min-h-11" icon={<Columns3 size={16} />} onClick={() => setMenu(true)}>
          Spalten
        </Button>
      </div>

      <div className="max-h-[70vh] overflow-auto rounded-lg border border-linie bg-white">
        <table className="table-fixed text-left text-sm" style={{ width: gesamt }}>
          <colgroup>
            {sichtbar.map((s, i) => (
              <col key={s.id} data-spalte={s.id} style={{ width: breiten[i] }} />
            ))}
          </colgroup>
          <thead className="text-xs uppercase tracking-wide text-gray-600">
            <tr>
              {sichtbar.map((s, i) => (
                <th key={s.id} className="sticky top-0 z-[5] bg-flaeche px-2 py-2 shadow-[0_1px_0_var(--color-linie)] pointer-coarse:h-11">
                  <span className={cx('block truncate', s.rechts && 'text-right')} title={s.label}>
                    {s.label}
                  </span>
                  <Griff
                    label={s.label}
                    breite={breiten[i]}
                    onBreite={(px) => setze(mitBreite(aktuell.current, s.id, px), false)}
                    onEnde={() => setze(aktuell.current)}
                    onAuto={() => setze(ohneBreite(aktuell.current, s.id))}
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {zeilen.map((z) => (
              <tr key={z.flugId} className="cursor-pointer border-t border-linie align-top hover:bg-flaeche" onClick={() => nav(`/einsaetze/${z.einsatz.id}`)}>
                {sichtbar.map((s) => (
                  <td
                    key={s.id}
                    className={cx('px-2 py-2 tabular-nums', s.nowrap ? 'truncate' : 'overflow-hidden break-words', s.rechts && 'text-right')}
                    title={s.nowrap ? TEXT[s.id](z) : undefined}
                    data-testid={s.id === 'startpunkt' ? 'flugbuch-startpunkt' : undefined}
                  >
                    {zelle(s.id, z)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-linie bg-flaeche font-bold">
              {dauer > 0 ? (
                <>
                  <td className="px-2 py-2" colSpan={dauer}>
                    {summeText}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatStunden(summe.minuten)}</td>
                  {dauer < sichtbar.length - 1 && <td colSpan={sichtbar.length - 1 - dauer} />}
                </>
              ) : (
                <td className="px-2 py-2" colSpan={sichtbar.length}>
                  {summeText} · {formatStunden(summe.minuten)}
                </td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>

      <Modal
        open={menu}
        onClose={() => setMenu(false)}
        title="Spalten"
        footer={
          <>
            <Button variant="secondary" onClick={() => setze(STANDARD)}>
              Standard wiederherstellen
            </Button>
            <Button onClick={() => setMenu(false)}>Fertig</Button>
          </>
        }
      >
        <p className="mb-2 text-sm text-gray-600">Gilt nur für dieses Gerät. Exporte enthalten immer alle Daten.</p>
        <ul>
          {SPALTEN.map((s) => {
            const an = !einstellung.ausgeblendet.includes(s.id)
            const b = breite(s)
            return (
              <li key={s.id} className="flex items-center gap-2 border-t border-linie">
                <div className="min-w-0 flex-1">
                  <Checkbox label={s.label} checked={an} disabled={s.fest} onChange={(v) => setze(mitSichtbarkeit(einstellung, s.id, v))} />
                </div>
                <Button variant="secondary" className="min-w-11 !px-0" aria-label={`${s.label} schmäler`} disabled={!an || b <= BREITE_MIN} onClick={() => setze(mitBreite(einstellung, s.id, b - SCHRITT))}>
                  <Minus size={18} />
                </Button>
                <Button variant="secondary" className="min-w-11 !px-0" aria-label={`${s.label} breiter`} disabled={!an || b >= BREITE_MAX} onClick={() => setze(mitBreite(einstellung, s.id, b + SCHRITT))}>
                  <Plus size={18} />
                </Button>
              </li>
            )
          })}
        </ul>
      </Modal>
    </div>
  )
}
