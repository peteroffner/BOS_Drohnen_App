import { History } from 'lucide-react'
import type { Einsatz } from '../../../db/types'
import { Card } from '../../../components/ui'
import { fmtDatumZeit } from '../../../lib/format'

/** Änderungsprotokoll (Administrator-Bearbeitungen nach Abschluss), neueste zuerst; nichts wird angezeigt, wenn leer. */
export function AenderungListe({ einsatz }: { einsatz: Einsatz }) {
  const liste = einsatz.aenderungen ?? []
  if (liste.length === 0) return null
  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <History size={18} /> Änderungsprotokoll ({liste.length})
        </span>
      }
    >
      <p className="mb-2 text-sm text-gray-600">Bearbeitungen durch Administratoren nach dem Abschluss – unveränderlich.</p>
      <ul className="flex flex-col divide-y divide-linie" data-testid="aenderungen">
        {[...liste].reverse().map((a) => (
          <li key={a.id} className="py-2">
            <div className="text-xs text-gray-600">
              {fmtDatumZeit(a.zeit)} · {a.autor}
            </div>
            <p className="whitespace-pre-wrap break-words">{a.kommentar}</p>
          </li>
        ))}
      </ul>
    </Card>
  )
}
