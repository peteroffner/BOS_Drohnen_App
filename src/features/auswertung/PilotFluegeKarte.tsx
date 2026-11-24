import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AmpelBadge, Badge, Card, Stat } from '../../components/ui'
import { formatStunden } from '../../lib/calc'
import { fmtDatum, fmtZeit, pilotName } from '../../lib/format'
import { ART_LABEL } from './export/flugbuchZeilen'
import type { PilotNachweis } from './flugstunden'

const fluege = (n: number) => (n === 1 ? '1 Flug' : `${n} Flüge`)

/** Auswertung bei Pilotenfilter: Kennzahlen und Flugliste des Piloten im Zeitraum. */
export function PilotFluegeKarte({ n }: { n: PilotNachweis }) {
  const vor = n.vorerfasst.minuten || n.vorerfasst.fluege
  return (
    <Card
      className="mb-4"
      title={
        <Link to={`/piloten/${n.pilot.id}`} className="hover:text-rot-700 hover:underline">
          {pilotName(n.pilot)}
        </Link>
      }
      actions={<AmpelBadge ampel={n.ampel} title={n.gruende.join(' · ') || undefined} />}
    >
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Flüge" value={n.summe.fluege} sub={`${n.einsatz.fluege} Einsatz / ${n.training.fluege} Training`} />
        <Stat label="Flugstunden" value={formatStunden(n.summe.minuten)} />
        <Stat label="Einsatz / Training" value={`${formatStunden(n.einsatz.minuten)} / ${formatStunden(n.training.minuten)}`} sub="Training inkl. Checkflug" />
        <Stat
          label="Gesamt laufend"
          value={formatStunden(n.gesamtLaufend.minuten)}
          sub={vor ? `inkl. vorerfasst ${formatStunden(n.vorerfasst.minuten)} (${fluege(n.vorerfasst.fluege)})` : `${fluege(n.gesamtLaufend.fluege)}, unabhängig vom Zeitraum`}
        />
      </div>
      {n.fluege.length ? (
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-linie text-left text-xs uppercase tracking-wide text-gray-500">
                <th className="py-2 pr-2">Datum</th>
                <th className="py-2 pr-2">Einsatz / Ort</th>
                <th className="py-2 pr-2">Gerät</th>
                <th className="py-2 pr-2 text-right">Dauer</th>
                <th className="py-2 pr-2">Art</th>
                <th className="w-11 py-2" aria-label="Einsatz öffnen" />
              </tr>
            </thead>
            <tbody>
              {[...n.fluege].reverse().map((f) => (
                <tr key={f.flugId} className="border-b border-linie">
                  <td className="py-2 pr-2 tabular-nums">
                    {fmtDatum(f.start)}
                    <span className="block text-xs text-gray-600">
                      {fmtZeit(f.start)} – {fmtZeit(f.landung)}
                    </span>
                  </td>
                  <td className="py-2 pr-2">
                    {f.ort || '–'}
                    {f.bezeichnung && <span className="block text-xs text-gray-600">{f.bezeichnung}</span>}
                  </td>
                  <td className="py-2 pr-2">{f.geraet}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{formatStunden(f.minuten)}</td>
                  <td className="py-2 pr-2">
                    <Badge color={f.art === 'einsatz' ? 'rot' : 'grau'}>{f.art === 'einsatz' ? 'Einsatz' : ART_LABEL[f.art]}</Badge>
                  </td>
                  <td className="py-1">
                    <Link to={`/einsaetze/${f.einsatzId}`} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-rot-700 hover:bg-rot-50" aria-label="Einsatz öffnen" title="Einsatz öffnen">
                      <ChevronRight size={20} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-gray-600">Keine Flüge dieses Piloten im gewählten Zeitraum.</p>
      )}
    </Card>
  )
}
