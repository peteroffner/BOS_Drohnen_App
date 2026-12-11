import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { db, jetzt, neueId } from '../../db/db'
import type { Termin, TerminArt } from '../../db/types'
import { Button, Checkbox, Modal, Select, TextArea, TextInput } from '../../components/ui'
import { fromLocalInput, toDateInput, toLocalInput } from '../../lib/format'
import { useMitgliedschaft } from '../auth/kontext'
import type { KalenderDaten } from './KalenderPage'
import {
  ganztaegigZeitraum,
  letzterTag,
  lokalesDatum,
  STATUS_LABEL,
  anzeigeStatus,
  terminFehler,
  terminUeberschneidungen,
  TERMIN_ARTEN,
  TERMIN_ART_LABEL,
  zeitraumText,
  ZWECK_LABEL,
} from './logik'

/** Termin anlegen / bearbeiten / löschen (nur mit Recht „termin.verwalten“) */
export function TerminModal({ start, daten, onClose }: { start: Termin; daten: KalenderDaten; onClose: () => void }) {
  const m = useMitgliedschaft()
  const neu = !start.id
  const [t, setT] = useState<Termin>(start)
  const [fehler, setFehler] = useState('')
  const [loeschen, setLoeschen] = useState(false)
  const set = (p: Partial<Termin>) => setT({ ...t, ...p })
  const konflikte = terminUeberschneidungen(t, daten.reservierungen, daten.ausleihen)

  const ganztaegigUmschalten = (an: boolean) => {
    if (an) {
      const von = lokalesDatum(new Date(t.von || Date.now()))
      const bis = lokalesDatum(new Date(t.bis || t.von || Date.now()))
      set({ ganztaegig: true, ...ganztaegigZeitraum(von, bis < von ? von : bis) })
    } else {
      const v = new Date(t.von)
      v.setHours(18, 0, 0, 0)
      set({ ganztaegig: false, von: v.toISOString(), bis: new Date(v.getTime() + 2 * 3600000).toISOString() })
    }
  }
  const geraetUmschalten = (id: string, an: boolean) => {
    const ids = (t.geraetIds ?? []).filter((x) => x !== id)
    set({ geraetIds: an ? [...ids, id] : ids })
  }

  const speichern = async () => {
    const f = terminFehler(t)
    if (f) return setFehler(f)
    const sauber: Termin = {
      ...t,
      id: t.id || neueId(),
      titel: t.titel.trim(),
      ort: t.ort?.trim() || undefined,
      beschreibung: t.beschreibung?.trim() || undefined,
      ganztaegig: t.ganztaegig || undefined,
      geraetIds: t.geraetIds?.length ? t.geraetIds : undefined,
      erstelltVon: neu ? { userId: m?.userId, name: m?.anzeigename ?? m?.email ?? '' } : t.erstelltVon,
      erstelltAm: neu ? jetzt() : t.erstelltAm,
      geaendertAm: jetzt(),
    }
    await db.termine.put(sauber)
    onClose()
  }

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={neu ? 'Neuer Termin' : 'Termin bearbeiten'}
        footer={
          <>
            {!neu && (
              <Button variant="ghost" className="mr-auto" icon={<Trash2 size={16} />} onClick={() => setLoeschen(true)}>
                Löschen
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              Abbrechen
            </Button>
            <Button onClick={() => void speichern()}>Speichern</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <TextInput label="Titel *" value={t.titel} onChange={(e) => set({ titel: e.target.value })} placeholder="z. B. Übung Hochwasserlage" />
          <Select
            label="Art *"
            value={t.art}
            onChange={(e) => set({ art: e.target.value as TerminArt })}
            options={TERMIN_ARTEN.map((a) => ({ value: a, label: TERMIN_ART_LABEL[a] }))}
          />
          <Checkbox label="Ganztägig" checked={!!t.ganztaegig} onChange={ganztaegigUmschalten} />
          {t.ganztaegig ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput
                label="Von *"
                type="date"
                value={toDateInput(t.von)}
                onChange={(e) => set(ganztaegigZeitraum(e.target.value, letzterTag(t) || e.target.value))}
              />
              <TextInput
                label="Bis *"
                type="date"
                value={letzterTag(t)}
                onChange={(e) => set(ganztaegigZeitraum(toDateInput(t.von), e.target.value))}
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput label="Von *" type="datetime-local" value={toLocalInput(t.von)} onChange={(e) => set({ von: fromLocalInput(e.target.value) ?? '' })} />
              <TextInput label="Bis *" type="datetime-local" value={toLocalInput(t.bis)} onChange={(e) => set({ bis: fromLocalInput(e.target.value) ?? '' })} />
            </div>
          )}
          <TextInput label="Ort" value={t.ort ?? ''} onChange={(e) => set({ ort: e.target.value })} placeholder="z. B. Feuerwehrhaus" />
          <TextArea label="Beschreibung" value={t.beschreibung ?? ''} onChange={(e) => set({ beschreibung: e.target.value })} />
          {daten.geraete.length > 0 && (
            <fieldset>
              <legend className="label">Betroffene Geräte (optional)</legend>
              {daten.geraete.map((g) => (
                <Checkbox key={g.id} label={g.name} checked={!!t.geraetIds?.includes(g.id)} onChange={(an) => geraetUmschalten(g.id, an)} />
              ))}
            </fieldset>
          )}
          {konflikte.length > 0 && (
            <div role="status" className="rounded-md border border-amber-200 bg-warn-bg p-3 text-sm font-semibold text-warn">
              {konflikte.map((k) => (
                <p key={k.id}>
                  Hinweis: {daten.geraete.find((g) => g.id === k.geraetId)?.name ?? 'Gerät'} ist reserviert – {k.organisation || ZWECK_LABEL[k.zweck]}, {zeitraumText(k.von, k.bis)} (
                  {STATUS_LABEL[anzeigeStatus(k, daten.ausleihen)]}).
                </p>
              ))}
              <p className="mt-1 font-normal">Der Termin kann trotzdem gespeichert werden.</p>
            </div>
          )}
          {fehler && (
            <p role="alert" className="text-sm font-semibold text-fehler">
              {fehler}
            </p>
          )}
        </div>
      </Modal>
      {loeschen && (
        <Modal
          open
          onClose={() => setLoeschen(false)}
          title="Termin löschen?"
          footer={
            <>
              <Button variant="secondary" onClick={() => setLoeschen(false)}>
                Abbrechen
              </Button>
              <Button
                variant="danger"
                icon={<Trash2 size={16} />}
                onClick={async () => {
                  await db.termine.delete(t.id)
                  onClose()
                }}
              >
                Endgültig löschen
              </Button>
            </>
          }
        >
          <p className="text-anthrazit">
            Der Termin <b>{t.titel}</b> wird für alle Benutzer gelöscht. Das kann nicht rückgängig gemacht werden.
          </p>
        </Modal>
      )}
    </>
  )
}
