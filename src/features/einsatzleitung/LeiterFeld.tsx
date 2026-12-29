import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Checkbox, Select, TextInput } from '../../components/ui'
import { db } from '../../db/db'
import type { Einsatzleiter } from '../../db/types'
import { CLOUD } from '../../lib/supabase'
import { useOrg } from '../../lib/useOrg'
import { useMitgliedschaft } from '../auth/kontext'
import { orgZugaenge, pilotKonten } from './data'
import { leiterAusGast, leiterAusKandidat, leiterKandidaten, MAX_NAME, zugaengeOhneProfil, type GastZugang, type Kandidat, type MitgliedZugang } from './logik'

const FREI = '__frei'
const GAST = 'u:'

export interface Kandidaten {
  liste: Kandidat[]
  /** Zugänge ohne Pilotprofil (nur online) */
  gaeste: GastZugang[]
  /** false: Zugänge unbekannt (lokaler Modus/offline) */
  zugaengeBekannt: boolean
}

/** Piloten der Organisation samt verknüpftem Zugang, dazu Zugänge ohne Pilotprofil (nur online) */
export function useKandidaten(): Kandidaten {
  const org = useOrg()
  const piloten = useLiveQuery(() => (org ? db.piloten.where('orgId').equals(org.id).toArray() : []), [org?.id])
  const [zugaenge, setZugaenge] = useState<MitgliedZugang[] | null>(null)
  useEffect(() => {
    let aktiv = true
    orgZugaenge().then(
      (z) => aktiv && setZugaenge(z),
      () => {},
    )
    return () => {
      aktiv = false
    }
  }, [])
  // den eigenen Zugang kennt die App auch offline
  const ich = useMitgliedschaft()
  return useMemo(() => {
    const konten = pilotKonten(zugaenge ?? [])
    if (ich?.pilotId) konten.set(ich.pilotId, ich.userId)
    const liste = leiterKandidaten(piloten ?? [], konten)
    // erst nach dem Laden der Piloten, sonst stünden alle Zugänge kurz als „ohne Profil“ da
    return { liste, gaeste: piloten ? zugaengeOhneProfil(zugaenge ?? [], liste) : [], zugaengeBekannt: !!zugaenge }
  }, [piloten, zugaenge, ich])
}

/** Einsatzleiter Drohnen: Pilot oder Zugang auswählen bzw. Name eintragen */
export function LeiterFeld({ wert, onChange, kandidaten }: { wert: Einsatzleiter; onChange: (l: Einsatzleiter) => void; kandidaten: Kandidaten }) {
  const { liste, gaeste, zugaengeBekannt } = kandidaten
  const gewaehlt = liste.find((k) => (wert.pilotId ? k.pilotId === wert.pilotId : !!wert.userId && k.userId === wert.userId))
  const gast = gewaehlt || wert.pilotId ? undefined : gaeste.find((g) => g.userId === wert.userId)
  const auswaehlbar = liste.length + gaeste.length > 0
  return (
    <div className="flex flex-col gap-2">
      {auswaehlbar && (
        <Select
          label="Einsatzleiter Drohnen"
          value={gewaehlt?.pilotId ?? (gast ? GAST + gast.userId : FREI)}
          onChange={(e) => {
            const v = e.target.value
            const k = liste.find((x) => x.pilotId === v)
            const g = gaeste.find((x) => GAST + x.userId === v)
            onChange(k ? leiterAusKandidat(k, wert) : g ? leiterAusGast(g) : { name: '' })
          }}
          options={[{ value: FREI, label: 'Name selbst eingeben …' }, ...liste.map((k) => ({ value: k.pilotId, label: k.name }))]}
          gruppe={{ label: 'Zugänge ohne Pilotprofil (z. B. externe Gäste)', options: gaeste.map((g) => ({ value: GAST + g.userId, label: g.name })) }}
          hint={
            !gewaehlt || gewaehlt.userId || wert.userId
              ? 'Nur eine Person mit App-Zugang kann die Lage selbst führen.'
              : zugaengeBekannt
                ? 'ohne App-Zugang – keine Einsatzleiter-Rechte in der App'
                : CLOUD
                  ? 'Zugang konnte nicht geprüft werden – ohne Verbindung bekommt die Person keine Einsatzleiter-Rechte.'
                  : 'Nur eine Person mit App-Zugang kann die Lage selbst führen.'
          }
        />
      )}
      {!gewaehlt && !gast && (
        <>
          <TextInput
            label={auswaehlbar ? 'Name des Einsatzleiters' : 'Einsatzleiter Drohnen'}
            value={wert.name}
            maxLength={MAX_NAME}
            onChange={(e) => onChange({ name: e.target.value, extern: wert.extern })}
          />
          <Checkbox checked={!!wert.extern} onChange={(extern) => onChange({ ...wert, extern })} label="extern (ohne Zugang)" />
        </>
      )}
    </div>
  )
}
