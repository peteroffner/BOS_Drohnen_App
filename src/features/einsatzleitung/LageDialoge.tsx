/** Dialoge zur Lage selbst: Einsatzdetails (Titel antippen) und „Lage bearbeiten“ samt Löschen */
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Modal, Select, TextArea, TextInput } from '../../components/ui'
import type { Lage, LageDetails } from '../../db/types'
import { fmtDatumZeit, fromLocalInput, toLocalInput } from '../../lib/format'
import { BemerkungEditor } from './BemerkungEditor'
import { einsatzleiterSetzen, lageBearbeiten, lageLoeschen, useAkteur } from './data'
import { Fehler } from './Fehler'
import { Formatiert } from './Formatiert'
import { LeiterFeld, useKandidaten } from './LeiterFeld'
import { EINSATZARTEN, MAX_DETAIL_KURZ, MAX_DETAIL_LANG, MAX_NAME, type LageRechte } from './logik'
import { useAktion } from './ui'

const FELDER: { feld: keyof LageDetails; label: string }[] = [
  { feld: 'einsatzart', label: 'Einsatzart' },
  { feld: 'alarmZeit', label: 'Alarmierungszeit' },
  { feld: 'alarmQuelle', label: 'Alarmiert durch (Leitstelle)' },
  { feld: 'leitungFeuerwehr', label: 'Einsatzleitung Feuerwehr (Name/Funktion)' },
  { feld: 'kontakt', label: 'Kontakt / Funkkanal' },
  { feld: 'beschreibung', label: 'Lagebeschreibung' },
  { feld: 'bemerkungen', label: 'Bemerkungen' },
]

export function DetailsDialog({ lage, darfBearbeiten, onClose }: { lage: Lage; darfBearbeiten: boolean; onClose: () => void }) {
  const wer = useAkteur()
  const [d, setD] = useState<LageDetails>(lage.details ?? {})
  const { fehler, laeuft, ausfuehren } = useAktion()
  const set = (teil: Partial<LageDetails>) => setD((x) => ({ ...x, ...teil }))
  const eingabe = (feld: 'alarmQuelle' | 'leitungFeuerwehr' | 'kontakt') => (
    <TextInput label={FELDER.find((f) => f.feld === feld)!.label} value={d[feld] ?? ''} maxLength={MAX_DETAIL_KURZ} onChange={(e) => set({ [feld]: e.target.value })} />
  )
  const vorhanden = FELDER.filter((f) => lage.details?.[f.feld])

  return (
    <Modal
      open
      onClose={onClose}
      title="Einsatzdetails"
      footer={
        darfBearbeiten ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Abbrechen
            </Button>
            <Button disabled={laeuft} onClick={async () => (await ausfuehren(() => lageBearbeiten(lage.id, { details: d }, wer))) && onClose()}>
              Speichern
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Schließen
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3">
        <p className="break-words font-bold">{lage.name}</p>
        {darfBearbeiten ? (
          <>
            <Select
              label="Einsatzart"
              value={d.einsatzart ?? ''}
              placeholder="– nicht angegeben –"
              onChange={(e) => set({ einsatzart: e.target.value })}
              options={EINSATZARTEN.map((a) => ({ value: a, label: a }))}
            />
            <TextInput label="Alarmierungszeit" type="datetime-local" value={toLocalInput(d.alarmZeit)} onChange={(e) => set({ alarmZeit: fromLocalInput(e.target.value) })} />
            {eingabe('alarmQuelle')}
            {eingabe('leitungFeuerwehr')}
            {eingabe('kontakt')}
            <TextArea label="Lagebeschreibung" rows={4} value={d.beschreibung ?? ''} maxLength={MAX_DETAIL_LANG} onChange={(e) => set({ beschreibung: e.target.value })} />
            <BemerkungEditor label="Bemerkungen" wert={d.bemerkungen ?? ''} onChange={(bemerkungen) => set({ bemerkungen })} />
            <Fehler text={fehler} />
          </>
        ) : vorhanden.length === 0 ? (
          <p className="text-sm text-gray-600">Noch keine Einsatzdetails erfasst.</p>
        ) : (
          <dl className="flex flex-col gap-2">
            {vorhanden.map(({ feld, label }) => (
              <div key={feld}>
                <dt className="text-xs text-gray-600">{label}</dt>
                {feld === 'bemerkungen' ? (
                  <dd>
                    <Formatiert text={lage.details!.bemerkungen!} />
                  </dd>
                ) : (
                  <dd className="whitespace-pre-wrap break-words text-sm font-semibold">{feld === 'alarmZeit' ? fmtDatumZeit(lage.details![feld]!) : lage.details![feld]}</dd>
                )}
              </div>
            ))}
          </dl>
        )}
      </div>
    </Modal>
  )
}

export function LageBearbeitenDialog({ lage, rechte, onClose }: { lage: Lage; rechte: LageRechte; onClose: () => void }) {
  const wer = useAkteur()
  const nav = useNavigate()
  const kandidaten = useKandidaten()
  const [name, setName] = useState(lage.name)
  const [ort, setOrt] = useState(lage.ort ?? '')
  const [leiter, setLeiter] = useState(lage.einsatzleiter)
  const [beginn, setBeginn] = useState(toLocalInput(lage.beginn))
  const [ende, setEnde] = useState(toLocalInput(lage.ende))
  const [loeschen, setLoeschen] = useState(false)
  const { fehler, laeuft, ausfuehren } = useAktion()

  const speichern = () =>
    ausfuehren(async () => {
      const l = lage.einsatzleiter
      // inzwischen bekannter Zugang des gewählten Piloten zählt als Änderung (gibt ihm die Rechte)
      const userId = leiter.userId ?? kandidaten.liste.find((k) => k.pilotId === leiter.pilotId)?.userId
      const gewechselt = leiter.name !== l.name || userId !== l.userId || leiter.pilotId !== l.pilotId || !!leiter.extern !== !!l.extern
      await lageBearbeiten(
        lage.id,
        {
          name,
          ort,
          // nur geänderte Zeiten: das Eingabefeld kennt keine Sekunden
          ...(rechte.nachbearbeiten && beginn !== toLocalInput(lage.beginn) ? { beginn: fromLocalInput(beginn) } : {}),
          ...(rechte.nachbearbeiten && ende !== toLocalInput(lage.ende) ? { ende: fromLocalInput(ende) } : {}),
        },
        wer,
      )
      // zuletzt: mit der Übergabe kann man die eigenen Rechte verlieren
      if (gewechselt) await einsatzleiterSetzen(lage.id, { ...leiter, userId }, wer)
      onClose()
    })

  if (loeschen)
    return (
      <Modal
        open
        onClose={onClose}
        title="Lage löschen?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLoeschen(false)}>
              Abbrechen
            </Button>
            <Button
              variant="danger"
              disabled={laeuft}
              onClick={async () => (await ausfuehren(() => lageLoeschen(lage.id, wer))) && nav('/einsatzleitung', { replace: true })}
            >
              Endgültig löschen
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2 text-sm">
          <p className="break-words font-bold">{lage.name}</p>
          <p>Die Lage verschwindet für alle Benutzer aus der Einsatzleitung – mit Lagekarte, Teams, Aufträgen, Tagebuch und Fotos.</p>
          <p>Die Fotos der Lage werden gelöscht. Die zugeordneten Einsätze bleiben unverändert erhalten.</p>
          <p>In der App lässt sich das nicht rückgängig machen.</p>
          <Fehler text={fehler} />
        </div>
      </Modal>
    )

  return (
    <Modal
      open
      onClose={onClose}
      title="Lage bearbeiten"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button disabled={laeuft || !name.trim() || !leiter.name.trim()} onClick={() => void speichern()}>
            Speichern
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <TextInput label="Name der Lage" value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} />
        <TextInput label="Ort" value={ort} maxLength={MAX_NAME} onChange={(e) => setOrt(e.target.value)} />
        <LeiterFeld wert={leiter} onChange={setLeiter} kandidaten={kandidaten} />
        {rechte.nachbearbeiten && (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextInput label="Beginn" type="datetime-local" value={beginn} onChange={(e) => setBeginn(e.target.value)} />
            <TextInput label="Ende" type="datetime-local" value={ende} onChange={(e) => setEnde(e.target.value)} />
          </div>
        )}
        <Fehler text={fehler} />
        {rechte.loeschen && (
          <Button variant="ghost" className="self-start !text-fehler" icon={<Trash2 size={18} />} onClick={() => setLoeschen(true)}>
            Lage löschen
          </Button>
        )}
      </div>
    </Modal>
  )
}
