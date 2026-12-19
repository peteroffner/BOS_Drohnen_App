import { CheckCircle2, Lock, NotebookPen, PenLine, TriangleAlert, Wrench } from 'lucide-react'
import { useState } from 'react'
import type { Einsatz, Geraet, Pilot } from '../../../db/types'
import { Badge, Button, Card, Checkbox, Modal, Segmented, TextArea, TextInput } from '../../../components/ui'
import { useMitgliedschaft } from '../../auth/kontext'
import { mitgliedName } from '../../auth/logik'
import { db, jetzt } from '../../../db/db'
import { fmtDatumZeit, fromDateInput, toDateInput } from '../../../lib/format'
import {
  abschlussHindernisseNeu,
  setzeUnterschrift,
  UNTERSCHRIFT_ROLLE_LABEL,
  unterschriftFuer,
  unterschriftSlots,
  weitereUnterschriften,
  zeigeUnterschriftSlots,
} from '../logic/abschluss'
import type { UnterschriftSlot } from '../logic/abschluss'
import { GERAET_STATUS_LABEL } from '../logic/einsatz'
import { aendereEinsatz } from '../data'
import { AutoFeld } from './AutoFeld'
import { UnterschriftFeld } from './Unterschrift'
import { sichereBildUrl } from '../../../lib/sicherheit'

const speichere = (id: string, patch: Partial<Einsatz>) => aendereEinsatz(id, (e) => Object.assign(e, patch))

/** Schritt 8: Anmerkungen, Unfall, Unterschriften, Abschließen */
export function AbschlussSchritt({
  einsatz,
  piloten,
  geraete,
  nurAnsicht = false,
  darfNachtrag = true,
  adminBearbeitung = false,
}: {
  einsatz: Einsatz
  piloten: Pilot[]
  geraete: Geraet[]
  nurAnsicht?: boolean
  darfNachtrag?: boolean
  /** Administrator-Bearbeitung eines abgeschlossenen Einsatzes: inhaltliche Felder editierbar, Unterschriften/Abschluss bleiben gesperrt */
  adminBearbeitung?: boolean
}) {
  const abgeschlossen = einsatz.status === 'abgeschlossen'
  /** Unterschriften/Abschluss: schreibgeschützt bei abgeschlossenem Einsatz (auch im Admin-Modus) oder ohne Berechtigung */
  const gesperrt = abgeschlossen || nurAnsicht
  /** inhaltliche Felder (Anmerkungen, Beschreibung, Unfall) */
  const felderGesperrt = abgeschlossen ? !adminBearbeitung : nurAnsicht
  const [ohneFlug, setOhneFlug] = useState(false)
  const [dialog, setDialog] = useState(false)
  const hindernisse = abschlussHindernisseNeu(einsatz, piloten, ohneFlug)
  const slots = zeigeUnterschriftSlots(einsatz) ? unterschriftSlots(einsatz, piloten) : []
  const extra = weitereUnterschriften(einsatz, piloten)
  const alt = einsatz.unterschrift

  return (
    <div className="flex flex-col gap-4">
      <Card title="Anmerkungen / Vorfälle">
        <div className="flex flex-col gap-4">
          <AutoFeld
            label="Anmerkungen / Vorfälle (mit Bezug lfd. Nr.)"
            mehrzeilig
            wert={einsatz.anmerkungen ?? ''}
            speichern={(v) => void speichere(einsatz.id, { anmerkungen: v || undefined })}
            disabled={felderGesperrt}
          />
          <AutoFeld
            label="Kurzbeschreibung für das Flugbuch"
            hint="Erscheint im Flugbuch in der Spalte „Beschreibung“ (sonst Grund des Fluges)"
            wert={einsatz.beschreibung ?? ''}
            speichern={(v) => void speichere(einsatz.id, { beschreibung: v || undefined })}
            disabled={felderGesperrt}
          />
          <Segmented
            label="Unfall"
            value={einsatz.unfall ? 'ja' : 'nein'}
            options={[
              { value: 'nein', label: 'nein' },
              { value: 'ja', label: 'ja' },
            ]}
            onChange={(v) => void speichere(einsatz.id, { unfall: v === 'ja' })}
            disabled={felderGesperrt}
          />
          {einsatz.unfall && (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput
                label="Datum der Meldung"
                type="date"
                value={toDateInput(einsatz.unfallMeldungDatum)}
                onChange={(e) => void speichere(einsatz.id, { unfallMeldungDatum: fromDateInput(e.target.value) })}
                disabled={felderGesperrt}
              />
              <AutoFeld
                label="Meldung an"
                wert={einsatz.unfallMeldungAn ?? ''}
                speichern={(v) => void speichere(einsatz.id, { unfallMeldungAn: v || undefined })}
                disabled={felderGesperrt}
                placeholder="z. B. Austro Control, Versicherung"
              />
            </div>
          )}
        </div>
      </Card>

      <Card
        title="Unterschriften"
        actions={
          slots.length > 0 && (
            <Badge color={slots.every((s) => unterschriftFuer(einsatz, s)?.dataUrl) ? 'gruen' : 'gelb'}>
              {slots.filter((s) => unterschriftFuer(einsatz, s)?.dataUrl).length}/{slots.length}
            </Badge>
          )
        }
      >
        {!gesperrt && (
          <p className="mb-3 text-sm text-gray-600">Jeder Pilot des Einsatzes und der Gruppenkommandant unterschreiben einzeln. Piloten werden in Schritt 1 (Einsatzdaten) eingetragen.</p>
        )}
        <div className="grid gap-4 lg:grid-cols-2">
          {slots.map((s) => (
            // freies Pilot-Feld: Schlüssel ändert sich mit dem Namen → stabiler React-key
            <UnterschriftKarte key={s.nameAenderbar && s.rolle === 'pilot' ? 'pilot-frei' : s.key} einsatz={einsatz} slot={s} gesperrt={gesperrt} />
          ))}
          {extra.map((u, i) => (
            <UnterschriftAnzeige key={`x${i}`} titel={`${UNTERSCHRIFT_ROLLE_LABEL[u.rolle]} (nicht mehr eingetragen)`} name={u.name} dataUrl={u.dataUrl} zeit={u.zeit} />
          ))}
          {alt && (alt.dataUrl || alt.name) && (
            <UnterschriftAnzeige titel="Unterschrift Pilot (frühere Erfassung)" name={alt.name} dataUrl={alt.dataUrl} zeit={alt.zeit} />
          )}
        </div>
      </Card>

      {abgeschlossen ? (
        <Card>
          <p className="flex items-center gap-2 font-semibold text-ok">
            <Lock size={18} /> Einsatz abgeschlossen am {fmtDatumZeit(einsatz.abgeschlossenAm)} – schreibgeschützt.
          </p>
          {einsatz.abschlussBestaetigung && (
            <ul className="mt-2 text-sm">
              <li>Drohne wieder einsatzbereit: <strong>{einsatz.abschlussBestaetigung.geraetEinsatzbereit ? 'ja' : 'nein'}</strong></li>
              <li>Drohne wieder in der Stationierungsfeuerwehr: <strong>{einsatz.abschlussBestaetigung.geraetInStationierung ? 'ja' : 'nein'}</strong></li>
            </ul>
          )}
        </Card>
      ) : nurAnsicht ? null : (
        <Card title="Einsatz abschließen">
          {einsatz.fluege.length === 0 && (
            <Checkbox checked={ohneFlug} onChange={setOhneFlug} label="Einsatz ohne Flug abschließen" hint="z. B. Flug abgebrochen, Wetter, Auftrag storniert" />
          )}
          {hindernisse.length > 0 && (
            <ul className="mb-3 list-disc pl-5 text-sm text-fehler">
              {hindernisse.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
          <p className="mb-3 text-sm text-gray-600">Nach dem Abschluss sind keine Änderungen mehr möglich – nur noch protokollierte Nachträge.</p>
          <Button size="lg" icon={<Lock size={20} />} disabled={hindernisse.length > 0} onClick={() => setDialog(true)}>
            Einsatz abschließen
          </Button>
        </Card>
      )}

      {dialog && !gesperrt && (
        <AbschlussDialog
          einsatz={einsatz}
          geraete={geraete}
          onClose={() => setDialog(false)}
          onAbschliessen={async (bestaetigung) => {
            await aendereEinsatz(einsatz.id, (e) => {
              if (abschlussHindernisseNeu(e, piloten, ohneFlug).length) return
              e.abschlussBestaetigung = bestaetigung
              e.status = 'abgeschlossen'
              e.abgeschlossenAm = jetzt()
            })
            setDialog(false)
          }}
        />
      )}

      {abgeschlossen && <Nachtraege einsatz={einsatz} darfHinzufuegen={darfNachtrag} />}
    </div>
  )
}

function UnterschriftKarte({ einsatz, slot, gesperrt }: { einsatz: Einsatz; slot: UnterschriftSlot; gesperrt: boolean }) {
  const u = unterschriftFuer(einsatz, slot)
  const titel = UNTERSCHRIFT_ROLLE_LABEL[slot.rolle]
  const name = u?.name || slot.name
  if (gesperrt) return <UnterschriftAnzeige titel={titel} name={name} dataUrl={u?.dataUrl} zeit={u?.zeit} />
  const setze = (patch: { name?: string; dataUrl?: string }) =>
    aendereEinsatz(einsatz.id, (e) => {
      e.unterschriften = setzeUnterschrift(e.unterschriften, slot, patch, jetzt())
    })
  return (
    <div className="flex flex-col gap-2 rounded-md border border-linie p-3" data-testid={`unterschrift-${slot.rolle}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-semibold">
          <PenLine size={18} aria-hidden /> {titel}
          {!slot.nameAenderbar && <span className="font-normal">– {name || 'ohne Namen'}</span>}
        </span>
        {u?.dataUrl ? (
          <Badge color="gruen">
            <CheckCircle2 size={14} /> unterschrieben
          </Badge>
        ) : (
          <Badge color="gelb">offen</Badge>
        )}
      </div>
      {slot.nameAenderbar && (
        <AutoFeld
          label={`Name ${titel}`}
          wert={name}
          placeholder={slot.rolle === 'gruppenkommandant' ? 'Name Gruppenkommandant' : 'Name Pilot'}
          speichern={(n) => void setze({ name: n })}
        />
      )}
      <UnterschriftFeld
        label={`Unterschrift ${titel} ${name}`.trim()}
        wert={u?.dataUrl || undefined}
        onChange={(dataUrl) => void setze({ dataUrl: dataUrl ?? '' })}
      />
      {u?.dataUrl && <p className="text-xs text-gray-600">Unterschrieben am {fmtDatumZeit(u.zeit)}</p>}
    </div>
  )
}

function UnterschriftAnzeige({ titel, name, dataUrl, zeit }: { titel: string; name?: string; dataUrl?: string; zeit?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-linie p-3">
      <span className="font-semibold">
        {titel}
        {name && <span className="font-normal"> – {name}</span>}
      </span>
      {dataUrl ? (
        <img src={sichereBildUrl(dataUrl)} alt={`${titel} ${name ?? ''}`.trim()} className="h-40 w-full rounded-md border border-linie bg-white object-contain" />
      ) : (
        <p className="text-sm text-gray-600">nicht unterschrieben</p>
      )}
      {dataUrl && zeit && <p className="text-xs text-gray-600">Unterschrieben am {fmtDatumZeit(zeit)}</p>}
    </div>
  )
}

type JaNein = 'ja' | 'nein'

/** Bestätigungsdialog „Einsatz abschließen?“ mit Fragen zum Gerät */
function AbschlussDialog({
  einsatz,
  geraete,
  onClose,
  onAbschliessen,
}: {
  einsatz: Einsatz
  geraete: Geraet[]
  onClose: () => void
  onAbschliessen: (b: NonNullable<Einsatz['abschlussBestaetigung']>) => Promise<void>
}) {
  const [bereit, setBereit] = useState<JaNein | undefined>(einsatz.abschlussBestaetigung ? (einsatz.abschlussBestaetigung.geraetEinsatzbereit ? 'ja' : 'nein') : undefined)
  const [station, setStation] = useState<JaNein | undefined>(
    einsatz.abschlussBestaetigung ? (einsatz.abschlussBestaetigung.geraetInStationierung ? 'ja' : 'nein') : undefined,
  )
  const [laeuft, setLaeuft] = useState(false)
  const [wartung, setWartung] = useState<'aus' | 'ok' | 'fehler'>('aus')
  const eigene = geraete.filter((g) => einsatz.geraetIds.includes(g.id))
  const optionen = [
    { value: 'ja' as const, label: 'Ja' },
    { value: 'nein' as const, label: 'Nein' },
  ]

  return (
    <Modal
      open
      onClose={onClose}
      title="Einsatz abschließen?"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            icon={<Lock size={18} />}
            disabled={!bereit || !station || laeuft}
            onClick={async () => {
              setLaeuft(true)
              try {
                await onAbschliessen({ geraetEinsatzbereit: bereit === 'ja', geraetInStationierung: station === 'ja' })
              } finally {
                setLaeuft(false)
              }
            }}
          >
            Ja, abschließen
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Segmented label="Ist die Drohne wieder einsatzbereit?" value={bereit} onChange={setBereit} options={optionen} />
        {bereit === 'nein' && (
          <div className="flex flex-col gap-2 rounded-md bg-warn-bg p-3 text-warn" role="alert">
            <p className="flex items-start gap-2 font-semibold">
              <TriangleAlert size={18} className="mt-0.5 shrink-0" /> Drohne nicht einsatzbereit – bitte Mangel erfassen und das Gerät auf „Wartung“ setzen.
            </p>
            {eigene.length > 0 && (
              <>
                <ul className="text-sm text-anthrazit">
                  {eigene.map((g) => (
                    <li key={g.id}>
                      {g.name}: <strong>{GERAET_STATUS_LABEL[g.status]}</strong>
                    </li>
                  ))}
                </ul>
                {eigene.some((g) => g.status === 'einsatzbereit') ? (
                  <div>
                    <Button
                      variant="secondary"
                      icon={<Wrench size={18} />}
                      onClick={async () => {
                        try {
                          for (const g of eigene) if (g.status === 'einsatzbereit') await db.geraete.update(g.id, { status: 'wartung' })
                          setWartung('ok')
                        } catch (err) {
                          console.error(err)
                          setWartung('fehler')
                        }
                      }}
                    >
                      Gerät{eigene.length === 1 ? '' : 'e'} auf Status „Wartung“ setzen
                    </Button>
                  </div>
                ) : (
                  wartung === 'ok' && <p className="text-sm font-semibold text-ok">Status „Wartung“ gesetzt.</p>
                )}
                {wartung === 'fehler' && <p className="text-sm font-semibold text-fehler">Status konnte nicht geändert werden (Berechtigung?).</p>}
              </>
            )}
          </div>
        )}
        <Segmented label="Ist die Drohne wieder in der Stationierungsfeuerwehr?" value={station} onChange={setStation} options={optionen} />
        <p className="text-sm text-gray-600">Nach dem Abschluss sind keine Änderungen mehr möglich – nur noch protokollierte Nachträge.</p>
      </div>
    </Modal>
  )
}

export function Nachtraege({ einsatz, darfHinzufuegen = true }: { einsatz: Einsatz; darfHinzufuegen?: boolean }) {
  const ich = useMitgliedschaft()
  // Cloud-Modus: Autor mit dem eigenen Namen vorbelegen
  const [autor, setAutor] = useState(() => (ich ? mitgliedName(ich) : ''))
  const [text, setText] = useState('')
  const [offen, setOffen] = useState(false)
  const liste = einsatz.nachtraege ?? []
  return (
    <Card title="Nachträge" actions={<Badge>{liste.length}</Badge>}>
      {liste.length > 0 && (
        <ol className="mb-4 flex flex-col divide-y divide-linie">
          {liste.map((n, i) => (
            <li key={i} className="py-2">
              <div className="text-xs text-gray-600">
                {fmtDatumZeit(n.zeit)} · {n.autor}
              </div>
              <div className="whitespace-pre-wrap break-words">{n.text}</div>
            </li>
          ))}
        </ol>
      )}
      {!darfHinzufuegen ? null : offen ? (
        <div className="flex flex-col gap-3">
          <TextInput label="Autor" value={autor} onChange={(e) => setAutor(e.target.value)} />
          <TextArea label="Nachtrag" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex gap-2">
            <Button
              disabled={!autor.trim() || !text.trim()}
              onClick={async () => {
                await aendereEinsatz(
                  einsatz.id,
                  (e) => {
                    e.nachtraege = [...(e.nachtraege ?? []), { zeit: jetzt(), autor: autor.trim(), text: text.trim() }]
                  },
                  true,
                )
                setText('')
                setOffen(false)
              }}
            >
              Nachtrag speichern
            </Button>
            <Button variant="secondary" onClick={() => setOffen(false)}>
              Abbrechen
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="secondary" icon={<NotebookPen size={18} />} onClick={() => setOffen(true)}>
          Nachtrag hinzufügen
        </Button>
      )}
    </Card>
  )
}
