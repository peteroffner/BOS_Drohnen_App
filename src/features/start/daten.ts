import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'

/** Termine und Reservierungen der Organisation (live) */
export const useKalenderDaten = (orgId: string) =>
  useLiveQuery(async () => {
    if (!orgId) return { termine: [], reservierungen: [] }
    const [termine, reservierungen] = await Promise.all([
      db.termine.where('orgId').equals(orgId).toArray(),
      db.reservierungen.where('orgId').equals(orgId).toArray(),
    ])
    return { termine, reservierungen }
  }, [orgId])
