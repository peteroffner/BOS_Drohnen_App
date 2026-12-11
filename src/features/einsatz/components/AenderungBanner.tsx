import { PencilLine } from 'lucide-react'
import { Button } from '../../../components/ui'

/** Banner während der Administrator-Bearbeitung eines abgeschlossenen Einsatzes */
export function AenderungBanner({ onBeenden }: { onBeenden: () => void }) {
  return (
    <div
      role="status"
      data-testid="admin-bearbeitung-banner"
      className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-md border-2 border-rot-700 bg-fehler-bg p-3 text-fehler"
    >
      <p className="flex min-w-0 items-center gap-2 font-bold">
        <PencilLine size={20} className="shrink-0" /> Bearbeitung nach Abschluss – wird protokolliert
      </p>
      <Button variant="secondary" onClick={onBeenden}>
        Bearbeitung beenden
      </Button>
    </div>
  )
}
