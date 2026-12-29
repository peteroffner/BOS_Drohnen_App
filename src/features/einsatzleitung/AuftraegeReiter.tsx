import { MapPin, Pencil } from 'lucide-react'
import { Badge, Button } from '../../components/ui'
import type { Auftrag, AuftragStatus, LageObjekt } from '../../db/types'
import { fmtZeit } from '../../lib/format'
import { auftragStatus, useAkteur } from './data'
import { Fehler } from './Fehler'
import { AUFTRAG_ART_LABEL, AUFTRAG_STATUS_LABEL, PRIORITAET_LABEL, type LageRechte, type LageTeam } from './logik'
import { AUFTRAG_STATUS_FARBE, PRIORITAET_FARBE, useAktion } from './ui'

export function AuftragKarte({
  auftrag: a,
  gebiet,
  teamName,
  extern,
  erlaubt,
  onGebiet,
  onBearbeiten,
}: {
  auftrag: Auftrag
  gebiet?: LageObjekt
  teamName: string
  /** Team ohne App: Gebiet muss weitergegeben werden */
  extern?: boolean
  /** Status, die der Benutzer setzen darf */
  erlaubt: AuftragStatus[]
  onGebiet: (o: LageObjekt) => void
  onBearbeiten?: () => void
}) {
  const wer = useAkteur()
  const { fehler, laeuft, ausfuehren } = useAktion()
  return (
    <article className="rounded-lg border border-linie bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 break-words font-bold">
          {AUFTRAG_ART_LABEL[a.art]} · {teamName}
        </h3>
        <span className="ml-auto flex gap-1">
          <Badge color={PRIORITAET_FARBE[a.prioritaet]}>{PRIORITAET_LABEL[a.prioritaet]}</Badge>
          <Badge color={AUFTRAG_STATUS_FARBE[a.status]}>{AUFTRAG_STATUS_LABEL[a.status]}</Badge>
        </span>
      </div>
      {a.hinweise && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{a.hinweise}</p>}
      <p className="mt-1 text-xs text-gray-600">
        Erteilt von {a.erteiltVon} um {fmtZeit(a.erteiltAm)}
      </p>
      {extern && <p className="mt-1 text-xs font-semibold text-warn">Externes Team ohne App – Gebiet per Koordinaten/KML weitergeben.</p>}
      {gebiet && (
        <Button variant="secondary" className="mt-2 max-w-full" icon={<MapPin size={18} />} onClick={() => onGebiet(gebiet)}>
          <span className="truncate">{gebiet.name}: Koordinaten</span>
        </Button>
      )}
      {onBearbeiten && (
        <Button variant="secondary" className="mt-2" icon={<Pencil size={18} />} onClick={onBearbeiten}>
          Bearbeiten
        </Button>
      )}
      {erlaubt.some((s) => s !== a.status) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {erlaubt
            .filter((s) => s !== a.status)
            .map((s) => (
              <Button key={s} variant={s === 'erledigt' ? 'ok' : 'secondary'} disabled={laeuft} onClick={() => void ausfuehren(() => auftragStatus(a.id, s, wer))}>
                {AUFTRAG_STATUS_LABEL[s]}
              </Button>
            ))}
        </div>
      )}
      <Fehler text={fehler} />
    </article>
  )
}

/** Welche Status darf der Benutzer setzen? */
export function erlaubteStatus(rechte: LageRechte, eigenesTeam: boolean): AuftragStatus[] {
  if (rechte.fuehren) return ['offen', 'in_arbeit', 'erledigt', 'abgebrochen']
  return rechte.melden && eigenesTeam ? ['in_arbeit', 'erledigt'] : []
}

export function AuftraegeReiter({
  auftraege,
  objekte,
  teams,
  eigene,
  rechte,
  onGebiet,
  onBearbeiten,
}: {
  auftraege: Auftrag[]
  objekte: LageObjekt[]
  teams: LageTeam[]
  /** einsatzIds der eigenen Teams */
  eigene: ReadonlySet<string>
  rechte: LageRechte
  onGebiet: (o: LageObjekt) => void
  /** nur bei der Nachbearbeitung */
  onBearbeiten: (a: Auftrag) => void
}) {
  const gebiete = objekte.filter((o) => o.geometrie.typ === 'polygon')
  const frei = gebiete.filter((g) => !auftraege.some((a) => a.gebietId === g.id))
  return (
    <div className="flex flex-col gap-3">
      {auftraege.length === 0 && <p className="text-sm text-gray-600">Noch keine Aufträge.</p>}
      {auftraege.map((a) => (
        <AuftragKarte
          key={a.id}
          auftrag={a}
          gebiet={objekte.find((o) => o.id === a.gebietId)}
          teamName={teams.find((t) => t.einsatzId === a.einsatzId)?.teamName ?? 'ohne Team'}
          extern={!!teams.find((t) => t.einsatzId === a.einsatzId)?.extern}
          erlaubt={erlaubteStatus(rechte, !!a.einsatzId && eigene.has(a.einsatzId))}
          onGebiet={onGebiet}
          onBearbeiten={rechte.nachbearbeiten ? () => onBearbeiten(a) : undefined}
        />
      ))}
      {frei.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-bold">Gebiete ohne Auftrag</h3>
          <div className="flex flex-wrap gap-2">
            {frei.map((g) => (
              <Button key={g.id} variant="secondary" className="max-w-full" icon={<MapPin size={18} />} onClick={() => onGebiet(g)}>
                <span className="truncate">{g.name}</span>
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
