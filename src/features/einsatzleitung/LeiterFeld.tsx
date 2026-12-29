import { useEffect, useState } from 'react'
import { Checkbox, Select, TextInput } from '../../components/ui'
import type { Einsatzleiter } from '../../db/types'
import { einsatzleiterKandidaten, type Kandidat } from './data'
import { MAX_NAME } from './logik'

const FREI = '__frei'

/** Konten der Organisation (nur online/Cloud; sonst leer → Freitext) */
export function useKandidaten(): Kandidat[] {
  const [liste, setListe] = useState<Kandidat[]>([])
  useEffect(() => {
    let aktiv = true
    einsatzleiterKandidaten().then(
      (k) => aktiv && setListe(k),
      () => {},
    )
    return () => {
      aktiv = false
    }
  }, [])
  return liste
}

/** Einsatzleiter Drohnen: Konto auswählen oder Name eintragen (auch externe Personen) */
export function LeiterFeld({ wert, onChange, kandidaten }: { wert: Einsatzleiter; onChange: (l: Einsatzleiter) => void; kandidaten: Kandidat[] }) {
  return (
    <div className="flex flex-col gap-2">
      {kandidaten.length > 0 && (
        <Select
          label="Einsatzleiter Drohnen"
          value={wert.userId ?? FREI}
          onChange={(e) => {
            const k = kandidaten.find((x) => x.userId === e.target.value)
            onChange(k ? { userId: k.userId, name: k.name } : { name: '' })
          }}
          options={[{ value: FREI, label: 'Name selbst eingeben …' }, ...kandidaten.map((k) => ({ value: k.userId, label: k.name }))]}
          hint="Nur eine Person mit Zugang kann die Lage selbst führen."
        />
      )}
      {!wert.userId && (
        <>
          <TextInput
            label={kandidaten.length ? 'Name des Einsatzleiters' : 'Einsatzleiter Drohnen'}
            value={wert.name}
            maxLength={MAX_NAME}
            onChange={(e) => onChange({ ...wert, name: e.target.value })}
          />
          <Checkbox checked={!!wert.extern} onChange={(extern) => onChange({ ...wert, extern })} label="extern (ohne Zugang)" />
        </>
      )}
    </div>
  )
}
