import { Lock } from 'lucide-react'
import { Outlet } from 'react-router-dom'
import { useModulErlaubt } from '../features/auth/kontext'
import type { ModulKey } from '../lib/rechte'
import { EmptyState, PageHeader } from './ui'

/** Seite für Benutzer, denen der Administrator das Modul entzogen hat. */
export function KeinZugriff() {
  return (
    <>
      <PageHeader title="Kein Zugriff" />
      <EmptyState
        icon={<Lock size={36} />}
        title="Modul nicht freigeschaltet"
        text="Dieses Modul ist für Ihren Zugang nicht freigeschaltet. Bitte wenden Sie sich an Ihren Administrator."
      />
    </>
  )
}

/** Routen-Wächter: zeigt die untergeordneten Routen nur, wenn das Modul freigeschaltet ist. */
export function ModulGuard({ modul }: { modul: ModulKey }) {
  return useModulErlaubt(modul) ? <Outlet /> : <KeinZugriff />
}
