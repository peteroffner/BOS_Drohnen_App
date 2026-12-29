import { ClipboardCopy, Download, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, Modal } from '../../components/ui'
import type { Auftrag, LageObjekt } from '../../db/types'
import { objektLoeschen, useAkteur } from './data'
import { fmtDms, fmtGrad, kmlDateiname, kmlErzeugen, kopierText, punkteVon } from './export'
import { Fehler } from './Fehler'
import { AUFTRAG_ART_LABEL, AUFTRAG_STATUS_LABEL, OBJEKT_ART_LABEL, type LageTeam } from './logik'
import { AUFTRAG_STATUS_FARBE, useAktion } from './ui'

function herunterladen(dateiname: string, inhalt: string) {
  const url = URL.createObjectURL(new Blob([inhalt], { type: 'application/vnd.google-earth.kml+xml' }))
  const a = document.createElement('a')
  a.href = url
  a.download = dateiname
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Gebiet bzw. Markierung mit allen Eckpunkten – zum Übertragen auf die Drohne */
export function GebietDialog({
  objekt,
  auftraege,
  teams,
  darfLoeschen,
  onClose,
}: {
  objekt: LageObjekt
  auftraege: Auftrag[]
  teams: LageTeam[]
  darfLoeschen: boolean
  onClose: () => void
}) {
  const wer = useAkteur()
  const [kopiert, setKopiert] = useState<'ja' | 'fehler'>()
  const [loeschen, setLoeschen] = useState(false)
  const { fehler, laeuft, ausfuehren } = useAktion()
  const punkte = punkteVon(objekt.geometrie)
  const zugewiesen = auftraege.filter((a) => a.gebietId === objekt.id)
  const teamName = (id?: string) => teams.find((t) => t.einsatzId === id)?.teamName ?? 'ohne Team'

  const kopieren = async () => {
    try {
      await navigator.clipboard.writeText(kopierText(punkte))
      setKopiert('ja')
    } catch {
      setKopiert('fehler')
    }
  }

  return (
    <Modal open onClose={onClose} title={<span className="break-words">{objekt.name}</span>}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge color={objekt.art === 'sperrzone' || objekt.art === 'gefahr' ? 'rot' : 'grau'}>{OBJEKT_ART_LABEL[objekt.art]}</Badge>
          <span>{objekt.geometrie.typ === 'polygon' ? `${punkte.length} Eckpunkte` : 'Punkt'}</span>
        </div>
        {objekt.notiz && <p className="whitespace-pre-wrap break-words text-sm">{objekt.notiz}</p>}
        {zugewiesen.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {zugewiesen.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2">
                <strong>{teamName(a.einsatzId)}</strong>
                <span>{AUFTRAG_ART_LABEL[a.art]}</span>
                <Badge color={AUFTRAG_STATUS_FARBE[a.status]}>{AUFTRAG_STATUS_LABEL[a.status]}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          objekt.geometrie.typ === 'polygon' && <p className="text-sm text-gray-600">Keinem Auftrag zugewiesen.</p>
        )}

        <table className="w-full border-collapse text-sm tabular-nums">
          <thead>
            <tr className="border-b-2 border-linie text-left">
              <th className="w-10 py-1 pr-2">Nr.</th>
              <th className="py-1 pr-2">Dezimalgrad (Breite, Länge)</th>
              <th className="py-1">Grad/Min./Sek.</th>
            </tr>
          </thead>
          <tbody className="select-text">
            {punkte.map((p, i) => (
              <tr key={i} className="border-b border-linie align-top">
                <td className="py-2 pr-2 font-bold">{i + 1}</td>
                <td className="py-2 pr-2">
                  <span className="whitespace-nowrap">{fmtGrad(p.lat)},</span> <span className="whitespace-nowrap">{fmtGrad(p.lng)}</span>
                </td>
                <td className="py-2">
                  {fmtDms(p)
                    .split(' ')
                    .map((teil) => (
                      <span key={teil} className="mr-2 inline-block whitespace-nowrap">
                        {teil}
                      </span>
                    ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex flex-wrap gap-2">
          <Button icon={<ClipboardCopy size={18} />} onClick={() => void kopieren()}>
            Alle kopieren
          </Button>
          <Button variant="secondary" icon={<Download size={18} />} onClick={() => herunterladen(kmlDateiname(objekt.name), kmlErzeugen(objekt.name, objekt.geometrie))}>
            Als KML herunterladen
          </Button>
        </div>
        <p role="status" className="text-sm font-semibold">
          {kopiert === 'ja' && <span className="text-ok">In die Zwischenablage kopiert.</span>}
          {kopiert === 'fehler' && <span className="text-fehler">Kopieren nicht möglich – bitte KML herunterladen oder Werte abschreiben.</span>}
        </p>
        <p className="text-xs text-gray-600">Die KML-Datei kann in DJI Pilot 2 importiert werden.</p>

        {darfLoeschen &&
          (loeschen ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-linie pt-3">
              <span className="text-sm font-semibold">Wirklich für alle entfernen?</span>
              <Button variant="danger" disabled={laeuft} onClick={async () => (await ausfuehren(() => objektLoeschen(objekt.id, wer))) && onClose()}>
                Entfernen
              </Button>
              <Button variant="secondary" onClick={() => setLoeschen(false)}>
                Abbrechen
              </Button>
            </div>
          ) : (
            <Button variant="ghost" className="self-start" icon={<Trash2 size={18} />} onClick={() => setLoeschen(true)}>
              Von der Karte entfernen
            </Button>
          ))}
        <Fehler text={fehler} />
      </div>
    </Modal>
  )
}
