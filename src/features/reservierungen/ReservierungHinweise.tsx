import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock } from 'lucide-react'
import { Link } from 'react-router-dom'
import { db } from '../../db/db'
import { Card, cx } from '../../components/ui'
import { fmtDatumZeit } from '../../lib/format'
import { useDarf } from '../auth/kontext'
import { erinnerungen, ZWECK_LABEL, zeitraumText } from './logik'

/** Erinnerungen auf der Startseite: offene Anträge, fällige Ausgaben, überfällige Rückgaben */
export function ReservierungHinweise({ orgId }: { orgId: string }) {
  const darfEntscheiden = useDarf('reservierung.entscheiden')
  const d = useLiveQuery(async () => {
    const [reservierungen, ausleihen, geraete] = await Promise.all([
      db.reservierungen.where('orgId').equals(orgId).toArray(),
      db.ausleihen.where('orgId').equals(orgId).toArray(),
      db.geraete.where('orgId').equals(orgId).toArray(),
    ])
    return { e: erinnerungen(reservierungen, ausleihen), geraete }
  }, [orgId])
  if (!d) return null
  const { e, geraete } = d
  const gName = (id: string) => geraete.find((g) => g.id === id)?.name ?? 'Gerät'
  const zeilen: { key: string; farbe: string; titel: string; text: string; to: string }[] = [
    ...(darfEntscheiden && e.offeneAntraege.length
      ? [{ key: 'antraege', farbe: 'border-l-amber-600', titel: `${e.offeneAntraege.length} offene${e.offeneAntraege.length === 1 ? 'r' : ''} Antrag/Anträge`, text: 'Reservierungen warten auf Freigabe.', to: '/reservierungen' }]
      : []),
    ...e.ausgabeHeute.map((r) => ({ key: 'h' + r.id, farbe: 'border-l-blau', titel: 'Ausgabe heute geplant', text: `${gName(r.geraetId)} → ${r.organisation || ZWECK_LABEL[r.zweck]}, ${zeitraumText(r.von, r.bis)}`, to: '/reservierungen' })),
    ...e.nichtAusgegeben.map((r) => ({ key: 'n' + r.id, farbe: 'border-l-amber-600', titel: 'Reservierung begonnen, nicht ausgegeben', text: `${gName(r.geraetId)} → ${r.organisation || ZWECK_LABEL[r.zweck]} seit ${fmtDatumZeit(r.von)} – Ausgabe starten oder stornieren?`, to: '/reservierungen' })),
    ...e.rueckgabeUeberfaellig.map((a) => ({ key: 'r' + a.id, farbe: 'border-l-fehler', titel: 'Rückgabe überfällig', text: `${gName(a.geraetId)} bei ${a.empfaenger} – geplant bis ${fmtDatumZeit(a.geplanteRueckgabe)}`, to: `/geraete/${a.geraetId}?tab=verleih` })),
  ]
  if (zeilen.length === 0) return null
  return (
    <Card title="Reservierungen & Verleih">
      <ul className="-m-4 divide-y divide-linie">
        {zeilen.map((z) => (
          <li key={z.key}>
            <Link to={z.to} className={cx('flex min-h-14 items-start gap-3 border-l-4 px-4 py-3 hover:bg-flaeche', z.farbe)}>
              <CalendarClock size={20} className="mt-0.5 shrink-0 text-anthrazit" />
              <span className="min-w-0">
                <span className="block font-semibold">{z.titel}</span>
                <span className="block text-sm text-gray-600">{z.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}
