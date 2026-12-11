import Dexie, { type EntityTable } from 'dexie'
import type {
  AppEinstellung,
  Einsatz,
  Geraet,
  Mangel,
  Organisation,
  Pilot,
  WartungsPruefung,
  Ausleihe,
  Reservierung,
  Termin,
} from './types'
import { erfassungsMiddleware, type OutboxEintrag } from '../sync/erfassung'

/**
 * Lokale Offline-Datenbank (IndexedDB). Schema-Änderungen nur über neue
 * `version(n)`-Blöcke – niemals bestehende Versionen ändern.
 */
export class BosDb extends Dexie {
  organisationen!: EntityTable<Organisation, 'id'>
  piloten!: EntityTable<Pilot, 'id'>
  geraete!: EntityTable<Geraet, 'id'>
  einsaetze!: EntityTable<Einsatz, 'id'>
  wartungen!: EntityTable<WartungsPruefung, 'id'>
  maengel!: EntityTable<Mangel, 'id'>
  einstellungen!: EntityTable<AppEinstellung, 'key'>
  ausleihen!: EntityTable<Ausleihe, 'id'>
  reservierungen!: EntityTable<Reservierung, 'id'>
  termine!: EntityTable<Termin, 'id'>
  /** Sync-Outbox (Cloud-Modus): ausstehende lokale Änderungen */
  outbox!: EntityTable<OutboxEintrag, 'seq'>

  constructor(name = 'bos-drohnen') {
    super(name)
    this.version(1).stores({
      organisationen: 'id',
      piloten: 'id, orgId, nachname, aktiv',
      geraete: 'id, orgId, name, status',
      einsaetze: 'id, orgId, datum, status, art',
      wartungen: 'id, orgId, geraetId, [geraetId+jahr+monat], datum',
      maengel: 'id, orgId, geraetId, einsatzId, behobenAm',
      einstellungen: 'key',
    })
    // Phase 2: Offline-Sync mit Supabase (Outbox). Sync-Cursor/Status in `einstellungen` (Keys `sync:*`).
    this.version(2).stores({
      outbox: '++seq, [tabelle+id], tabelle, status',
    })
    // Verleih von Geräten an andere Organisationen (Übergabe-/Rückgabeprotokoll)
    this.version(3).stores({
      ausleihen: 'id, orgId, geraetId, status',
    })
    // Reservierungen (Antrag → Genehmigung → Ausgabe)
    this.version(4).stores({
      reservierungen: 'id, orgId, geraetId, status, von',
    })
    // Allgemeiner Kalender (Übungen, Schulungen …)
    this.version(5).stores({
      termine: 'id, orgId, von',
    })
    // Zentrale Änderungserfassung für die Outbox (src/sync/erfassung.ts)
    this.use(erfassungsMiddleware)
  }
}

export const db = new BosDb()

export const neueId = (): string => crypto.randomUUID()
export const jetzt = (): string => new Date().toISOString()

/** Schlüssel der aktiven Organisation in `einstellungen` */
export const AKTIVE_ORG_KEY = 'aktiveOrgId'
