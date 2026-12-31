import { ClipboardPlus, PlaneLanding, PlaneTakeoff, Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Einsatz, Flug, Geraet, Pilot } from '../../../db/types'
import { Badge, Button, Card, Checkbox, EmptyState, Field, Modal, Select, TextInput } from '../../../components/ui'
import { db, jetzt, neueId } from '../../../db/db'
import { dauerMinuten } from '../../../lib/calc'
import { fmtDatum, fmtZeit, fromLocalInput, pilotName, toDateInput, toLocalInput } from '../../../lib/format'
import type { FlugFreigabe } from '../logic/checkliste'
import { akkuNummer, einsatzPiloten, geraetAuswaehlbar, formatLaufzeit, laufenderFlug, nachStart, naechsteFlugNr, vorschlagPilotId } from '../logic/einsatz'
import { aendereEinsatz, EinsatzGesperrtError } from '../data'
import { pruefeNachtrag } from '../logic/nachtrag'
import { pilotwechselText } from '../../../lib/stats'
import { startpunktText } from '../../karte/startpunkt'
import { flugPilotName, pruefeWechsel, sortierteWechsel, uebernehmePilot, vorschlagWechsel, type WechselEintrag } from './FlugLogik'
import { PilotAmSteuer } from './FlugPilotwechsel'
import { StartpunktFeld } from './FlugStartpunkt'
import { useStartpunkt } from './FlugStartpunktHook'
import { UebersteuernModal, UebersteuerungenListe } from './Uebersteuern'

interface Props {
  einsatz: Einsatz
  piloten: Pilot[]
  geraete: Geraet[]
  freigabe: FlugFreigabe
  gesperrt: boolean
}

const fmtV = (v?: number) => (v === undefined ? '' : `${v.toLocaleString('de-AT')} V`)
/** Alte Flüge (vor 12/2026) können Akkuspannungen haben – nur dann Spalten anzeigen */
const hatSpannung = (fluege: Flug[]) => fluege.some((f) => f.spannungVor != null || f.spannungNach != null)

/** Schritt 5: Flüge starten/landen, Flüge-Tabelle */
export function FluegeSchritt({ einsatz, piloten, geraete, freigabe, gesperrt }: Props) {
  const [startOffen, setStartOffen] = useState(false)
  const [landungOffen, setLandungOffen] = useState(false)
  const [uebOffen, setUebOffen] = useState(false)
  const [nachtragOffen, setNachtragOffen] = useState(false)
  const [bearbeite, setBearbeite] = useState<Flug | null>(null)
  const laufend = laufenderFlug(einsatz)
  const einsatzGeraete = geraete.filter((g) => einsatz.geraetIds.includes(g.id))
  /** Flüge starten/landen/Pilot wechseln nur im laufenden Einsatz – bei abgeschlossenem nur Korrigieren (Admin-Bearbeitung) */
  const betrieb = !gesperrt && einsatz.status !== 'abgeschlossen'
  /** Vergessene Flüge nachtragen: Admin-Bearbeitung (abgeschlossen) bzw. Bearbeitungsrecht im laufenden/nachzubereitenden Einsatz */
  const nachtrag = !gesperrt && einsatz.status !== 'vorbereitung'

  return (
    <div className="flex flex-col gap-4">
      {betrieb && laufend && (
        <LaufenderFlug flug={laufend} einsatz={einsatz} piloten={piloten} geraete={geraete} onLanden={() => setLandungOffen(true)} />
      )}

      {betrieb && !laufend && (
        <Card>
          {!freigabe.frei ? (
            <div className="flex flex-col gap-3">
              <div role="alert" className="rounded-md border-2 border-fehler bg-fehler-bg p-3 text-fehler">
                <p className="font-bold">Flug noch nicht freigegeben</p>
                <p className="text-sm">
                  {freigabe.offen.length} Pflichtpunkt{freigabe.offen.length === 1 ? '' : 'e'} in Vorbereitung, Vorflug- oder Betriebskontrolle offen.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" icon={<ShieldAlert size={18} />} onClick={() => setUebOffen(true)}>
                  Mit Begründung übersteuern
                </Button>
              </div>
            </div>
          ) : einsatzGeraete.length === 0 ? (
            <p>
              Für diesen Einsatz ist kein Fluggerät gewählt. Bitte in <b>Schritt 1 – Einsatzdaten</b> ein Gerät auswählen
              {geraete.length === 0 && (
                <>
                  {' '}
                  (zuerst unter{' '}
                  <Link className="font-semibold text-rot-700 underline" to="/geraete">
                    Geräte
                  </Link>{' '}
                  anlegen)
                </>
              )}
              .
            </p>
          ) : (
            <Button size="lg" className="w-full sm:w-auto" icon={<PlaneTakeoff size={24} />} onClick={() => setStartOffen(true)}>
              Flug {naechsteFlugNr(einsatz)} starten
            </Button>
          )}
          {einsatz.fluege.length > 0 && (
            <p className="mt-3 text-sm text-gray-600">Vor jedem weiteren Flug (Akkuwechsel) die Punkte 12–17 erneut prüfen.</p>
          )}
          <div className="mt-3">
            <UebersteuerungenListe einsatz={einsatz} />
          </div>
        </Card>
      )}

      <Card
        title="Verwendete Akkus / Flug"
        actions={
          nachtrag && (
            <Button size="sm" variant="secondary" icon={<ClipboardPlus size={18} />} onClick={() => setNachtragOffen(true)}>
              Flug nachtragen
            </Button>
          )
        }
      >
        {einsatz.fluege.length === 0 ? (
          <EmptyState title="Noch keine Flüge" />
        ) : (
          <FlugTabelle einsatz={einsatz} piloten={piloten} geraete={geraete} onBearbeiten={gesperrt ? undefined : setBearbeite} />
        )}
      </Card>

      {startOffen && (
        <FlugStartModal einsatz={einsatz} piloten={piloten} geraete={einsatzGeraete} onClose={() => setStartOffen(false)} />
      )}
      {nachtragOffen && nachtrag && (
        <FlugNachtragModal einsatz={einsatz} piloten={piloten} geraete={einsatzGeraete.length ? einsatzGeraete : geraete} onClose={() => setNachtragOffen(false)} />
      )}
      {landungOffen && laufend && <LandungModal einsatz={einsatz} flug={laufend} onClose={() => setLandungOffen(false)} />}
      {bearbeite && (
        <FlugBearbeitenModal einsatz={einsatz} flug={bearbeite} piloten={piloten} geraete={einsatzGeraete.length ? einsatzGeraete : geraete} onClose={() => setBearbeite(null)} />
      )}
      <UebersteuernModal open={uebOffen} onClose={() => setUebOffen(false)} einsatz={einsatz} offen={freigabe.offen} />
    </div>
  )
}

function LaufenderFlug({ flug, einsatz, piloten, geraete, onLanden }: { flug: Flug; einsatz: Einsatz; piloten: Pilot[]; geraete: Geraet[]; onLanden: () => void }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  const sek = (now - new Date(flug.start).getTime()) / 1000
  const geraet = geraete.find((g) => g.id === flug.geraetId)
  const sp = startpunktText(flug.startpunkt)
  return (
    <section className="rounded-lg border-4 border-rot-700 bg-white p-4 text-center" aria-live="polite">
      <div className="text-sm font-bold uppercase tracking-widest text-rot-700">Flug {flug.nr} läuft</div>
      <div className="my-2 text-6xl font-bold tabular-nums text-dunkel sm:text-7xl" data-testid="laufzeit">
        {formatLaufzeit(sek)}
      </div>
      <div className="mb-4 text-sm text-gray-700">
        Start {fmtZeit(flug.start)} · {geraet?.name ?? ''}
        {flug.akkuId && ` · Akku ${akkuNummer(geraete, flug)}`}
        {sp && <span className="block">Startpunkt: {sp}</span>}
      </div>
      <PilotAmSteuer einsatz={einsatz} flug={flug} piloten={piloten} />
      <Button size="lg" className="w-full" icon={<PlaneLanding size={26} />} onClick={onLanden}>
        Gelandet
      </Button>
    </section>
  )
}

/** Pilot-Auswahl: Piloten des Einsatzes zuerst, danach weitere aktive Piloten der Organisation */
function PilotSelect({ id, einsatz, piloten, value, onChange, leer }: { id: string; einsatz: Einsatz; piloten: Pilot[]; value: string; onChange: (v: string) => void; leer: 'mit-extern' | 'waehlen' }) {
  const imEinsatz = einsatzPiloten(einsatz)
  const einsatzIds = imEinsatz.map((r) => r.pilotId).filter((x): x is string => !!x)
  const einsatzOptionen = einsatzIds.map((pid) => ({ value: pid, label: pilotName(piloten.find((p) => p.id === pid)) || imEinsatz.find((r) => r.pilotId === pid)?.name || pid }))
  const weitere = piloten.filter((p) => (p.aktiv || p.id === value) && !einsatzIds.includes(p.id)).map((p) => ({ value: p.id, label: pilotName(p) }))
  const extern = einsatz.rollen.pilot && !einsatz.rollen.pilot.pilotId ? einsatz.rollen.pilot.name : ''
  const opt = (o: { value: string; label: string }) => (
    <option key={o.value} value={o.value}>
      {o.label}
    </option>
  )
  return (
    <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{leer === 'mit-extern' && extern ? `${extern} (extern)` : '– wählen –'}</option>
      {einsatzOptionen.length > 0 && weitere.length > 0 ? (
        <>
          <optgroup label="Piloten dieses Einsatzes">{einsatzOptionen.map(opt)}</optgroup>
          <optgroup label="Weitere Piloten der Organisation">{weitere.map(opt)}</optgroup>
        </>
      ) : (
        [...einsatzOptionen, ...weitere].map(opt)
      )}
    </select>
  )
}

function useFlugFormular(einsatz: Einsatz, piloten: Pilot[], geraete: Geraet[], f?: Flug, pilotLabel?: string, nachtrag = false) {
  const vorPilot = f?.pilotId ?? vorschlagPilotId(einsatz)
  const letzter = [...einsatz.fluege].sort(nachStart).at(-1)
  const vorGeraet = f?.geraetId ?? letzter?.geraetId ?? geraete[0]?.id ?? ''
  const [pilotId, setPilotId] = useState(vorPilot)
  const [geraetId, setGeraetId] = useState(vorGeraet)
  const [akkuId, setAkkuId] = useState(f?.akkuId ?? '')
  const geraet = geraete.find((g) => g.id === geraetId)
  const verliehen = useLiveQuery(async () => new Map((await db.ausleihen.where('status').equals('verliehen').toArray()).map((a) => [a.geraetId, a.empfaenger])), []) ?? new Map<string, string>()
  const auswahl = (g: Geraet) => geraetAuswaehlbar(g, verliehen.get(g.id))
  const hinweis = geraet ? auswahl(geraet) : undefined
  const akkus = (geraet?.akkus ?? []).filter((a) => a.art === 'drohne' && (nachtrag || a.status !== 'ausgemustert' || a.id === akkuId))
  const einsatzIds = einsatzPiloten(einsatz).map((r) => r.pilotId).filter((x): x is string => !!x)
  const felder = (
    <>
      <Field label={pilotLabel ?? (f?.pilotWechsel?.length ? 'Pilot beim Start' : 'Pilot')} hint={einsatzIds.length > 1 ? 'Piloten laut Einsatzdaten – weitere Piloten in Schritt 1 ergänzen' : undefined}>
        {(id) => <PilotSelect id={id} einsatz={einsatz} piloten={piloten} value={pilotId} onChange={setPilotId} leer="mit-extern" />}
      </Field>
      <Select
        label="Fluggerät"
        value={geraetId}
        onChange={(e) => {
          setGeraetId(e.target.value)
          setAkkuId('')
        }}
        options={geraete.map((g) => {
          const a = auswahl(g)
          // bereits eingetragenes Gerät (Korrektur) bleibt wählbar, auch wenn es inzwischen in Wartung ist
          const bestehend = nachtrag || g.id === f?.geraetId
          const zusatz = a.grund ? ` (${a.grund})` : a.hinweis ? ` (verliehen an ${verliehen.get(g.id) || 'andere Organisation'})` : ''
          return { value: g.id, label: g.name + zusatz, disabled: !a.ok && !bestehend }
        })}
        hint={nachtrag ? (hinweis && !hinweis.ok ? `Gerät ${hinweis.grund} – für den Nachtrag trotzdem wählbar.` : undefined) : hinweis?.hinweis ?? (hinweis && !hinweis.ok && geraet?.id !== f?.geraetId ? `Gerät ${hinweis.grund} – bitte anderes Gerät wählen.` : undefined)}
      />
      <Select
        label="Akku"
        value={akkuId}
        onChange={(e) => setAkkuId(e.target.value)}
        options={akkus.map((a) => ({ value: a.id, label: `Akku ${a.nummer}${a.status === 'beobachten' ? ' (beobachten)' : a.status === 'ausgemustert' ? ' (ausgemustert)' : ''}` }))}
        placeholder={akkus.length ? '– wählen –' : 'keine Akkus erfasst'}
      />
    </>
  )
  return { pilotId, geraetId, akkuId, felder, geraetGesperrt: !nachtrag && !!hinweis && !hinweis.ok && geraetId !== f?.geraetId }
}

function FlugStartModal({ einsatz, piloten, geraete, onClose }: { einsatz: Einsatz; piloten: Pilot[]; geraete: Geraet[]; onClose: () => void }) {
  const form = useFlugFormular(einsatz, piloten, geraete)
  const sp = useStartpunkt(einsatz)
  const [zwischencheck, setZwischencheck] = useState(false)
  const weitererFlug = einsatz.fluege.length > 0
  const ok = !!form.geraetId && !form.geraetGesperrt && (!!form.pilotId || !!einsatz.rollen.pilot?.name)
  return (
    <Modal
      open
      onClose={onClose}
      title={`Flug ${naechsteFlugNr(einsatz)} starten`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            disabled={!ok}
            icon={<PlaneTakeoff size={20} />}
            onClick={async () => {
              const start = jetzt()
              const startpunkt = sp.wert()
              await aendereEinsatz(einsatz.id, (e) => {
                if (laufenderFlug(e)) return
                e.fluege.push({
                  id: neueId(),
                  nr: naechsteFlugNr(e),
                  pilotId: form.pilotId,
                  geraetId: form.geraetId,
                  akkuId: form.akkuId || undefined,
                  start,
                  zwischencheck: weitererFlug ? zwischencheck : false,
                  ...(startpunkt ? { startpunkt } : {}),
                })
                e.status = 'laufend'
                // Pilot, der noch nicht in den Einsatzdaten steht, als weiteren Piloten übernehmen
                uebernehmePilot(e, piloten, form.pilotId)
              })
              onClose()
            }}
          >
            Start – Zeit läuft
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {form.felder}
        <StartpunktFeld einsatz={einsatz} sp={sp} />
        {weitererFlug && (
          <div className="rounded-md border border-linie bg-flaeche px-3">
            <Checkbox checked={zwischencheck} onChange={setZwischencheck} label="Zwischenchecks (Punkte 12–17) erledigt" hint="Vor jedem weiteren Flug (Akkuwechsel) prüfen" />
          </div>
        )}
      </div>
    </Modal>
  )
}

function LandungModal({ einsatz, flug, onClose }: { einsatz: Einsatz; flug: Flug; onClose: () => void }) {
  const [bemerkung, setBemerkung] = useState('')
  return (
    <Modal
      open
      onClose={onClose}
      title={`Flug ${flug.nr} – gelandet`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            icon={<PlaneLanding size={20} />}
            onClick={async () => {
              const landung = jetzt()
              await aendereEinsatz(einsatz.id, (e) => {
                const f = e.fluege.find((x) => x.id === flug.id)
                if (!f || f.landung) return
                f.landung = landung
                if (bemerkung.trim()) f.bemerkung = bemerkung.trim()
              })
              onClose()
            }}
          >
            Landung speichern
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p>Landezeit wird beim Speichern auf „jetzt“ gesetzt.</p>
        <TextInput label="Bemerkung (optional)" value={bemerkung} onChange={(e) => setBemerkung(e.target.value)} autoFocus />
      </div>
    </Modal>
  )
}

/** Speichern mit Fehlermeldung, falls z. B. die Admin-Bearbeitung inzwischen abgelaufen ist. */
function useSpeichern(einsatzId: string, onClose: () => void) {
  const [fehler, setFehler] = useState('')
  const [laeuft, setLaeuft] = useState(false)
  return {
    laeuft,
    ausfuehren: async (fn: (e: Einsatz) => void) => {
      setLaeuft(true)
      try {
        await aendereEinsatz(einsatzId, fn)
        onClose()
      } catch (err) {
        console.error(err)
        setFehler(err instanceof EinsatzGesperrtError ? 'Die Admin-Bearbeitung ist beendet – bitte neu starten.' : 'Speichern fehlgeschlagen.')
        setLaeuft(false)
      }
    },
    meldung: fehler && (
      <p role="alert" className="font-semibold text-fehler">
        {fehler}
      </p>
    ),
  }
}

/** Zustand der Pilotwechsel eines Flugs (Korrigieren und Nachtragen). */
function usePilotwechsel(einsatz: Einsatz, startIso: string | undefined, landIso: string | undefined, startPilotId: string, flug?: Flug) {
  const [wechsel, setWechsel] = useState<WechselEintrag[]>(() =>
    [...(flug?.pilotWechsel ?? [])]
      .sort((a, b) => a.zeit.localeCompare(b.zeit))
      .map((w, i) => ({ schluessel: `w${i}`, original: w.zeit, eingabe: toLocalInput(w.zeit), pilotId: w.pilotId })),
  )
  const [zaehler, setZaehler] = useState(0)
  const wechselFehler = pruefeWechsel(startIso, landIso, startPilotId, wechsel)
  const einsatzPilotIds = einsatzPiloten(einsatz).map((r) => r.pilotId).filter((x): x is string => !!x)
  return {
    wechsel,
    setWechsel,
    wechselFehler,
    wechselOk: wechselFehler.every((x) => !x),
    aendereWechsel: (i: number, teil: Partial<WechselEintrag>) => setWechsel((x) => x.map((w, j) => (j === i ? { ...w, ...teil } : w))),
    fuegeWechselHinzu: () => {
      if (!startIso) return
      const v = vorschlagWechsel(startIso, landIso, startPilotId, wechsel, einsatzPilotIds)
      setWechsel((x) => [...x, { schluessel: `n${zaehler}`, eingabe: toLocalInput(v.zeit), pilotId: v.pilotId }])
      setZaehler((z) => z + 1)
    },
  }
}

function PilotwechselListe({ einsatz, piloten, startIso, pw }: { einsatz: Einsatz; piloten: Pilot[]; startIso: string | undefined; pw: ReturnType<typeof usePilotwechsel> }) {
  const { wechsel, setWechsel, wechselFehler, wechselOk, aendereWechsel, fuegeWechselHinzu } = pw
  return (
    <section className="rounded-md border border-linie p-3" data-testid="wechsel-liste" aria-label="Wer ist geflogen?">
      <h3 className="mb-1 text-sm font-bold">Wer ist geflogen?</h3>
      <p className="mb-3 text-sm text-gray-700">
        Erster Pilot ist der Pilot beim Start (oben bei „Pilot beim Start“). Hier folgen die Pilotwechsel während des Flugs, jeweils mit Uhrzeit.
      </p>
      {wechsel.length === 0 && <p className="mb-3 text-sm text-gray-600">Kein Pilotwechsel – der Pilot beim Start ist den ganzen Flug geflogen.</p>}
      <ul className="flex flex-col gap-3">
        {wechsel.map((w, i) => (
          <li key={w.schluessel} className="rounded-md border border-linie bg-flaeche p-3" data-testid="wechsel-zeile">
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput label={`Wechsel ${i + 1}: Uhrzeit`} type="datetime-local" value={w.eingabe} onChange={(e) => aendereWechsel(i, { eingabe: e.target.value })} error={wechselFehler[i] && !wechselFehler[i]!.includes('Pilot') ? wechselFehler[i] : undefined} />
              <Field label={`Wechsel ${i + 1}: neuer Pilot`} error={wechselFehler[i] && wechselFehler[i]!.includes('Pilot') ? wechselFehler[i] : undefined}>
                {(id) => <PilotSelect id={id} einsatz={einsatz} piloten={piloten} value={w.pilotId} onChange={(v) => aendereWechsel(i, { pilotId: v })} leer="waehlen" />}
              </Field>
            </div>
            <div className="mt-2 flex justify-end">
              <Button variant="ghost" aria-label={`Wechsel ${i + 1} entfernen`} icon={<Trash2 size={18} />} onClick={() => setWechsel((x) => x.filter((_, j) => j !== i))}>
                Entfernen
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Button variant="secondary" className="mt-3 w-full sm:w-auto" icon={<Plus size={18} />} disabled={!startIso} onClick={fuegeWechselHinzu}>
        Pilotwechsel hinzufügen
      </Button>
      {!wechselOk && <p role="alert" className="mt-2 text-sm font-semibold text-fehler">Bitte die markierten Pilotwechsel korrigieren, sonst kann nicht gespeichert werden.</p>}
    </section>
  )
}

/** Vergessenen Flug nachträglich erfassen (ohne Flugfreigabe/Stoppuhr). */
function FlugNachtragModal({ einsatz, piloten, geraete, onClose }: { einsatz: Einsatz; piloten: Pilot[]; geraete: Geraet[]; onClose: () => void }) {
  const form = useFlugFormular(einsatz, piloten, geraete, undefined, undefined, true)
  const sp = useStartpunkt(einsatz)
  const [datum, setDatum] = useState(toDateInput(einsatz.datum))
  const [start, setStart] = useState('')
  const [landung, setLandung] = useState('')
  const [zc, setZc] = useState(false)
  const [bemerkung, setBemerkung] = useState('')
  const zeiten = pruefeNachtrag(einsatz, datum, start, landung)
  const pw = usePilotwechsel(einsatz, zeiten.startIso, zeiten.landIso, form.pilotId)
  const speichern = useSpeichern(einsatz.id, onClose)
  const ausgefuellt = !!(datum && start && landung)
  const ok = !zeiten.fehler && pw.wechselOk && !!form.geraetId && (!!form.pilotId || !!einsatz.rollen.pilot?.name)
  return (
    <Modal
      open
      onClose={onClose}
      title="Flug nachtragen"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            disabled={!ok || speichern.laeuft}
            icon={<ClipboardPlus size={20} />}
            onClick={() => {
              const startpunkt = sp.wert()
              const wechsel = sortierteWechsel(pw.wechsel)
              void speichern.ausfuehren((e) => {
                e.fluege.push({
                  id: neueId(),
                  nr: naechsteFlugNr(e),
                  pilotId: form.pilotId,
                  geraetId: form.geraetId,
                  akkuId: form.akkuId || undefined,
                  start: zeiten.startIso!,
                  landung: zeiten.landIso!,
                  zwischencheck: zc,
                  ...(bemerkung.trim() ? { bemerkung: bemerkung.trim() } : {}),
                  ...(startpunkt ? { startpunkt } : {}),
                  ...(wechsel.length ? { pilotWechsel: wechsel } : {}),
                  nachgetragen: true,
                  nachgetragenAm: jetzt(),
                })
                for (const id of [form.pilotId, ...wechsel.map((w) => w.pilotId)]) uebernehmePilot(e, piloten, id)
              })
            }}
          >
            Flug speichern
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {speichern.meldung}
        <p className="text-sm text-gray-700">Für vergessene, bereits beendete Flüge. Der Flug wird als „nachgetragen“ gekennzeichnet.</p>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div className="col-span-2 sm:col-span-1">
            <TextInput label="Datum" type="date" value={datum} onChange={(e) => setDatum(e.target.value)} />
          </div>
          <TextInput label="Startzeit" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          <TextInput label="Landezeit" type="time" value={landung} onChange={(e) => setLandung(e.target.value)} />
        </div>
        {ausgefuellt && zeiten.fehler && (
          <p role="alert" className="text-sm font-semibold text-fehler">
            {zeiten.fehler}
          </p>
        )}
        {!zeiten.fehler && (
          <div role="status" className="text-sm">
            <p>Flugdauer: {zeiten.minuten} min</p>
            {zeiten.warnungen.map((w) => (
              <p key={w} className="mt-1 font-semibold text-gray-800">
                ⚠ {w}
              </p>
            ))}
          </div>
        )}
        {form.felder}
        <StartpunktFeld einsatz={einsatz} sp={sp} />
        <PilotwechselListe einsatz={einsatz} piloten={piloten} startIso={zeiten.startIso} pw={pw} />
        <Checkbox checked={zc} onChange={setZc} label="Zwischencheck (Punkte 12–17) erledigt" />
        <TextInput label="Bemerkung" value={bemerkung} onChange={(e) => setBemerkung(e.target.value)} />
      </div>
    </Modal>
  )
}

function FlugBearbeitenModal({ einsatz, flug, piloten, geraete, onClose }: { einsatz: Einsatz; flug: Flug; piloten: Pilot[]; geraete: Geraet[]; onClose: () => void }) {
  const form = useFlugFormular(einsatz, piloten, geraete, flug, 'Pilot beim Start')
  const sp = useStartpunkt(einsatz, flug)
  const abgeschlossen = einsatz.status === 'abgeschlossen'
  const [start, setStart] = useState(toLocalInput(flug.start))
  const [landung, setLandung] = useState(toLocalInput(flug.landung))
  const [zc, setZc] = useState(flug.zwischencheck)
  const [bemerkung, setBemerkung] = useState(flug.bemerkung ?? '')
  const [loeschen, setLoeschen] = useState(false)
  const startIso = fromLocalInput(start)
  const landIso = fromLocalInput(landung)
  const fehler = !startIso ? 'Startzeit fehlt' : landIso && landIso < startIso ? 'Landung liegt vor dem Start' : !landIso && abgeschlossen ? 'Landezeit fehlt (Einsatz ist abgeschlossen)' : undefined
  const pw = usePilotwechsel(einsatz, startIso, landIso, form.pilotId, flug)
  const { wechsel, wechselOk } = pw
  const speichern = useSpeichern(einsatz.id, onClose)
  return (
    <Modal
      open
      onClose={onClose}
      title={`Flug ${flug.nr} korrigieren`}
      footer={
        <>
          {loeschen ? (
            <Button
              variant="danger"
              onClick={() =>
                void speichern.ausfuehren((e) => {
                  e.fluege = e.fluege.filter((x) => x.id !== flug.id)
                })
              }
            >
              Wirklich löschen
            </Button>
          ) : (
            <Button variant="ghost" icon={<Trash2 size={18} />} onClick={() => setLoeschen(true)}>
              Flug löschen
            </Button>
          )}
          <Button
            disabled={!!fehler || !wechselOk}
            onClick={() =>
              void speichern.ausfuehren((e) => {
                const f = e.fluege.find((x) => x.id === flug.id)
                if (!f) return
                Object.assign(f, {
                  pilotId: form.pilotId,
                  geraetId: form.geraetId,
                  akkuId: form.akkuId || undefined,
                  start: startIso!,
                  landung: landIso,
                  zwischencheck: zc,
                  bemerkung: bemerkung.trim() || undefined,
                })
                // alte Spannungswerte (spannungVor/Nach) bleiben unverändert erhalten
                const startpunkt = sp.wert()
                if (startpunkt) f.startpunkt = startpunkt
                else delete f.startpunkt
                const gespeichert = sortierteWechsel(wechsel)
                if (gespeichert.length) f.pilotWechsel = gespeichert
                else delete f.pilotWechsel
                for (const id of [form.pilotId, ...gespeichert.map((w) => w.pilotId)]) uebernehmePilot(e, piloten, id)
              })
            }
          >
            Speichern
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {speichern.meldung}
        {flug.nachgetragen && <p className="text-sm text-gray-600">Nachgetragener Flug{flug.nachgetragenAm ? ` (erfasst am ${fmtDatum(flug.nachgetragenAm)})` : ''}.</p>}
        {form.felder}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} error={!startIso ? fehler : undefined} />
          <TextInput label="Landung" type="datetime-local" value={landung} onChange={(e) => setLandung(e.target.value)} error={startIso ? fehler : undefined} hint={abgeschlossen ? undefined : 'leer = Flug läuft noch'} />
        </div>
        <StartpunktFeld einsatz={einsatz} sp={sp} />
        <PilotwechselListe einsatz={einsatz} piloten={piloten} startIso={startIso} pw={pw} />
        <Checkbox checked={zc} onChange={setZc} label="Zwischencheck (Punkte 12–17) erledigt" />
        <TextInput label="Bemerkung" value={bemerkung} onChange={(e) => setBemerkung(e.target.value)} />
      </div>
    </Modal>
  )
}

export function FlugTabelle({ einsatz, piloten, geraete, onBearbeiten }: { einsatz: Einsatz; piloten: Pilot[]; geraete: Geraet[]; onBearbeiten?: (f: Flug) => void }) {
  const fluege = [...einsatz.fluege].sort(nachStart)
  const summe = fluege.reduce((s, f) => s + dauerMinuten(f.start, f.landung), 0)
  const mehrereGeraete = new Set(fluege.map((f) => f.geraetId)).size > 1
  const spannung = hatSpannung(fluege)
  const pName = (id: string) => flugPilotName(einsatz, piloten, id) || einsatz.rollen.pilot?.name || 'Pilot ?'
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead>
          <tr className="border-b-2 border-linie text-xs uppercase tracking-wide text-gray-600">
            <th className="py-2 pr-2">Nr.</th>
            <th className="py-2 pr-2">Akku</th>
            {spannung && <th className="py-2 pr-2">Spannung vor</th>}
            {spannung && <th className="py-2 pr-2">Spannung nach</th>}
            <th className="py-2 pr-2">Start</th>
            <th className="py-2 pr-2">Landung</th>
            <th className="py-2 pr-2">Dauer</th>
            <th className="py-2 pr-2">Zwischencheck</th>
            <th className="py-2 pr-2">Pilot</th>
            <th className="py-2 pr-2">Startpunkt</th>
            {onBearbeiten && <th className="sticky -right-4 bg-white py-2" />}
          </tr>
        </thead>
        <tbody>
          {fluege.map((f, i) => {
            const wechselText = pilotwechselText(f, pName)
            const g = geraete.find((x) => x.id === f.geraetId)
            return (
              <tr key={f.id} className="border-b border-linie">
                <td className="py-2 pr-2 font-bold">
                  {f.nr}
                  {f.nachgetragen && (
                    <span className="block">
                      <Badge color="gelb">nachgetragen</Badge>
                    </span>
                  )}
                </td>
                <td className="py-2 pr-2">
                  {akkuNummer(geraete, f)}
                  {mehrereGeraete && g && <span className="block text-xs text-gray-600">{g.name}</span>}
                </td>
                {spannung && <td className="py-2 pr-2 tabular-nums">{fmtV(f.spannungVor)}</td>}
                {spannung && <td className="py-2 pr-2 tabular-nums">{fmtV(f.spannungNach)}</td>}
                <td className="py-2 pr-2 tabular-nums">{fmtZeit(f.start)}</td>
                <td className="py-2 pr-2 tabular-nums">{f.landung ? fmtZeit(f.landung) : <Badge color="rot">läuft</Badge>}</td>
                <td className="py-2 pr-2 tabular-nums">{f.landung ? `${dauerMinuten(f.start, f.landung)} min` : ''}</td>
                <td className="py-2 pr-2">{f.zwischencheck ? '✓' : i === 0 || f.nr === 1 ? '–' : <Badge color="gelb">nein</Badge>}</td>
                <td className="py-2 pr-2">
                  {wechselText ? (
                    <span className="block" data-testid="pilotwechsel">
                      {wechselText}
                    </span>
                  ) : (
                    <span className="whitespace-nowrap">{pName(f.pilotId)}</span>
                  )}
                </td>
                <td className="py-2 pr-2">
                  {f.startpunkt?.bezeichnung && <span className="block font-semibold">{f.startpunkt.bezeichnung}</span>}
                  {f.startpunkt?.position && <span className="block text-xs tabular-nums text-gray-600">{startpunktText({ position: f.startpunkt.position })}</span>}
                </td>
                {onBearbeiten && (
                  <td className="sticky -right-4 bg-white py-1 pl-1 pr-2 text-right shadow-[-6px_0_6px_-6px_rgba(0,0,0,0.25)]">
                    <Button size="sm" variant="ghost" aria-label={`Flug ${f.nr} korrigieren`} onClick={() => onBearbeiten(f)}>
                      <Pencil size={16} />
                    </Button>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td className="py-2 pr-2" colSpan={spannung ? 6 : 4}>
              {fluege.length} {fluege.length === 1 ? 'Flug' : 'Flüge'}
            </td>
            <td className="py-2 pr-2 tabular-nums">{summe} min</td>
            <td colSpan={onBearbeiten ? 4 : 3} />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
