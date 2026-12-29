/** Startseite: Hinweis auf aktive Lagen */
import { ChevronRight, Radar } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useModulErlaubt } from '../auth/kontext'
import { useLagen } from './data'

export function LageKachel({ orgId }: { orgId: string }) {
  const erlaubt = useModulErlaubt('modul.einsatzleitung')
  const aktive = useLagen(orgId)?.filter((l) => l.status === 'aktiv') ?? []
  if (!erlaubt || aktive.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      {aktive.map((l) => (
        <Link key={l.id} to={`/einsatzleitung/${l.id}`} className="flex min-h-14 items-center gap-3 rounded-lg bg-dunkel px-4 py-2 text-white">
          <Radar size={22} className="shrink-0" />
          <span className="min-w-0 flex-1 break-words">
            Einsatzleitung aktiv: <strong>{l.name}</strong>
          </span>
          <span className="flex shrink-0 items-center font-semibold">
            öffnen <ChevronRight size={20} />
          </span>
        </Link>
      ))}
    </div>
  )
}
