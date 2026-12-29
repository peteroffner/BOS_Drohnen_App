import { ArrowLeft, ArrowRight, FileDown, PencilLine, Printer, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { db, jetzt } from '../../db/db'
import type { ChecklistAntwort, ChecklistItem, ChecklistPhase, Einsatz } from '../../db/types'
import { Badge, Button, Card, Checkbox, EmptyState, Modal, NurAnsichtHinweis } from '../../components/ui'
import { formatStunden } from '../../lib/calc'
import { loeschFolgen } from './logic/loeschen'
import { fmtDatumZeit } from '../../lib/format'
import { useOrg } from '../../lib/useOrg'
import { useDarf, useEinsatzRechte, useMitgliedschaft } from '../auth/kontext'
import { mitgliedName } from '../auth/logik'
import { EinsatzLageAbschnitt } from '../einsatzleitung/EinsatzLageAbschnitt'
import { VORLAGEN } from '../../templates/checkliste_v9'
import { AbschlussSchritt } from './components/Abschluss'
import { AenderungBanner } from './components/AenderungBanner'
import { AenderungDialog } from './components/AenderungDialog'
import { AenderungListe } from './components/AenderungListe'
import { ChecklisteSektion } from './components/Checkliste'
import { EinsatzDatenForm } from './components/EinsatzDatenForm'
import { EinsatzendeSchritt } from './components/Einsatzende'
import { EinsatzProtokoll } from './components/EinsatzProtokoll'
import { EreignisLog } from './components/EreignisLog'
import { FluegeSchritt } from './components/Fluege'
import { KarteCard } from './components/KarteCard'
import { SchrittLeiste } from './components/SchrittLeiste'
import { schritte, startSchritt } from './logic/schritte'
import { aendereEinsatz, beendeAdminBearbeitung, gleicheMaengelAb, loescheEinsatz, speichereAntwort, starteAdminBearbeitung, useAdminBearbeitung, useEinsaetze, useGeraete, useMaengel, usePiloten } from './data'
import { flugFreigabe, istDronespaceItem, sektionenFuerPhase } from './logic/checkliste'
import { ART_LABEL, STATUS_FARBE, STATUS_LABEL } from './logic/einsatz'

const PHASE_JE_SCHRITT: Record<number, ChecklistPhase> = { 2: 'vorbereitung', 3: 'vorflug', 4: 'betrieb', 7: 'nachkontrolle' }

/** Felder aus Schritt 1 (Einsatzdaten) */
const DATEN_FELDER = [
  'datum',
  'art',
  'alarmierungVon',
  'grund',
  'fluggebiet',
  'gemeinde',
  'position',
  'geraetIds',
  'rechtsgrundlage',
  'openUnterkategorie',
  'bescheidNr',
  'flugart',
  'geplanteFlughoeheM',
  'payload',
  'rollen',
] as const satisfies readonly (keyof Einsatz)[]

export function EinsatzDetailPage() {
  const { id = '' } = useParams()
  const org = useOrg()
  const orgId = org?.id ?? ''
  const einsatz = useLiveQuery(async () => (await db.einsaetze.get(id)) ?? null, [id])
  const piloten = usePiloten(orgId)
  const geraete = useGeraete(orgId)
  const maengel = useMaengel(orgId)
  const einsaetze = useEinsaetze(orgId)

  if (einsatz === undefined || !org || !piloten || !geraete || !maengel || !einsaetze) return null
  if (einsatz === null || einsatz.orgId !== org.id) {
    return (
      <EmptyState
        title="Einsatz nicht gefunden"
        action={
          <Link to="/einsaetze" className="font-semibold text-rot-700 underline">
            Zur Einsatzliste
          </Link>
        }
      />
    )
  }
  return (
    <Detail
      key={einsatz.id}
      einsatz={einsatz}
      ctx={{ org, piloten, geraete, maengel, einsaetze }}
    />
  )
}

type Ctx = {
  org: NonNullable<ReturnType<typeof useOrg>>
  piloten: NonNullable<ReturnType<typeof usePiloten>>
  geraete: NonNullable<ReturnType<typeof useGeraete>>
  maengel: NonNullable<ReturnType<typeof useMaengel>>
  einsaetze: NonNullable<ReturnType<typeof useEinsaetze>>
}

function Detail({ einsatz, ctx }: { einsatz: Einsatz; ctx: Ctx }) {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const [loeschen, setLoeschen] = useState(false)
  const [alleMaengel, setAlleMaengel] = useState(false)
  const [bestaetigt, setBestaetigt] = useState(false)
  const [gespeichert, setGespeichert] = useState(false)
  const [adminDialog, setAdminDialog] = useState(false)
  const [pdf, setPdf] = useState<'aus' | 'laeuft' | 'fehler'>('aus')
  const vorlage = VORLAGEN[einsatz.vorlageId]
  const liste = schritte(einsatz, vorlage)
  const [vorschlag] = useState(() => startSchritt(einsatz, liste))
  const aktiv = Math.min(8, Math.max(1, Number(params.get('schritt')) || vorschlag))
  const rechte = useEinsatzRechte(einsatz)
  const abgeschlossen = einsatz.status === 'abgeschlossen'
  const ich = useMitgliedschaft()
  const darfAdminBearbeiten = useDarf('einsatz.abgeschlossen_bearbeiten')
  /** Administrator-Bearbeitung nach Abschluss läuft (Kommentar im Änderungsprotokoll angelegt) */
  const adminModus = useAdminBearbeitung(einsatz.id) && abgeschlossen && darfAdminBearbeiten
  /** schreibgeschützt: abgeschlossen (außer Admin-Bearbeitung) ODER keine Berechtigung (Cloud-Modus) */
  const gesperrt = abgeschlossen ? !adminModus : !rechte.bearbeiten
  const freigabe = vorlage ? flugFreigabe(einsatz, vorlage) : { frei: true, offen: [], uebersteuert: [] }

  const geheZu = (nr: number) => {
    setParams((p) => {
      const n = new URLSearchParams(p)
      n.set('schritt', String(nr))
      return n
    }, { replace: true })
    window.scrollTo({ top: 0 })
  }

  const onAntwort = (item: ChecklistItem, wert: ChecklistAntwort | undefined) => {
    if (gesperrt) return
    void speichereAntwort(einsatz.id, item.id, wert, (e) => {
      if (istDronespaceItem(item)) e.dronespaceGeprueft = wert === true ? jetzt() : undefined
    })
  }

  const phase = PHASE_JE_SCHRITT[aktiv]
  const titel = liste[aktiv - 1].titel

  return (
    <>
      <div className="print:hidden">
        <div className="mb-3">
          <Link to="/einsaetze" className="inline-flex min-h-11 items-center gap-1 font-semibold text-rot-700">
            <ArrowLeft size={18} /> Einsätze
          </Link>
        </div>
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-bold text-dunkel">{einsatz.fluggebiet || einsatz.grund || 'Einsatz'}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-700">
              <Badge color={einsatz.art === 'einsatz' ? 'rot' : 'grau'}>{ART_LABEL[einsatz.art]}</Badge>
              <span>{fmtDatumZeit(einsatz.datum)}</span>
              {einsatz.gemeinde && <span>· {einsatz.gemeinde}</span>}
              <Badge color={STATUS_FARBE[einsatz.status]}>{STATUS_LABEL[einsatz.status]}</Badge>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon={<FileDown size={18} />}
              disabled={pdf === 'laeuft'}
              onClick={async () => {
                setPdf('laeuft')
                try {
                  const { exportEinsatzPdf } = await import('../auswertung/export/einsatzPdf')
                  await exportEinsatzPdf(einsatz.id)
                  setPdf('aus')
                } catch (err) {
                  console.error(err)
                  setPdf('fehler')
                }
              }}
            >
              {pdf === 'laeuft' ? 'PDF wird erstellt …' : 'PDF-Protokoll'}
            </Button>
            <Button variant="secondary" icon={<Printer size={18} />} onClick={() => window.print()}>
              Protokoll drucken
            </Button>
            {abgeschlossen && darfAdminBearbeiten && !adminModus && (
              <Button variant="secondary" icon={<PencilLine size={18} />} onClick={() => setAdminDialog(true)}>
                Bearbeiten (Admin)
              </Button>
            )}
            {rechte.loeschen && (
              <Button variant="secondary" icon={<Trash2 size={18} />} onClick={() => setLoeschen(true)} aria-label="Einsatz löschen">
                <span className="hidden sm:inline">Löschen</span>
              </Button>
            )}
          </div>
        </header>

        {pdf === 'fehler' && (
          <p role="alert" className="mb-3 font-semibold text-fehler">
            PDF konnte nicht erstellt werden – bitte „Protokoll drucken“ verwenden.
          </p>
        )}
        {!abgeschlossen && !rechte.bearbeiten && (
          <NurAnsichtHinweis className="mb-3" text="Keine Berechtigung – nur Ansicht. Diesen Einsatz können nur der Anleger, eingetragene Piloten, Sachbearbeiter Drohne oder Administratoren bearbeiten." />
        )}
        {adminModus && <AenderungBanner onBeenden={() => beendeAdminBearbeitung(einsatz.id)} />}
        <EinsatzLageAbschnitt einsatz={einsatz} />
        <SchrittLeiste liste={liste} aktiv={aktiv} onWahl={geheZu} />
        <h2 className="mb-3 mt-4 text-xl font-bold text-dunkel">
          <span className="text-rot-700">{aktiv}.</span> {titel}
        </h2>

        <div className="flex flex-col gap-4">
          {aktiv === 1 && (
            <>
              <EinsatzDatenForm
                start={einsatz}
                org={ctx.org}
                piloten={ctx.piloten}
                geraete={ctx.geraete}
                maengel={ctx.maengel}
                einsaetze={ctx.einsaetze}
                gesperrt={gesperrt}
                speichernLabel="Änderungen speichern"
                onSpeichern={async (neu) => {
                  await aendereEinsatz(einsatz.id, (e) => {
                    for (const k of DATEN_FELDER) (e as unknown as Record<string, unknown>)[k] = neu[k]
                  })
                  await gleicheMaengelAb(einsatz.id)
                  setGespeichert(true)
                  window.setTimeout(() => setGespeichert(false), 2500)
                }}
              />
              {gespeichert && (
                <p role="status" className="font-semibold text-ok">
                  Gespeichert
                </p>
              )}
              <KarteCard einsatz={einsatz} />
            </>
          )}

          {phase && vorlage && (
            <>
              {aktiv === 2 && <KarteCard einsatz={einsatz} />}
              {sektionenFuerPhase(vorlage, phase).map((s) => (
                <ChecklisteSektion key={s.id} sektion={s} einsatz={einsatz} gesperrt={gesperrt} onAntwort={onAntwort} />
              ))}
              {aktiv === 4 && !gesperrt && (
                <Card>
                  {freigabe.frei ? (
                    <p className="font-semibold text-ok">Alle Pflichtpunkte erledigt{freigabe.uebersteuert.length > 0 && ' bzw. übersteuert'} – Flug kann durchgeführt werden.</p>
                  ) : (
                    <p className="font-semibold text-fehler">
                      Noch {freigabe.offen.length} Pflichtpunkt{freigabe.offen.length === 1 ? '' : 'e'} in Schritt 2–4 offen.
                    </p>
                  )}
                </Card>
              )}
            </>
          )}
          {phase && !vorlage && <EmptyState title={`Checklisten-Vorlage „${einsatz.vorlageId}“ nicht gefunden`} />}

          {aktiv === 5 && (
            <>
              <FluegeSchritt einsatz={einsatz} piloten={ctx.piloten} geraete={ctx.geraete} freigabe={freigabe} gesperrt={gesperrt} />
              <EreignisLog einsatz={einsatz} gesperrt={gesperrt} />
            </>
          )}
          {aktiv === 6 && <EinsatzendeSchritt einsatz={einsatz} gesperrt={gesperrt} />}
          {aktiv === 8 && (
            <>
              <AbschlussSchritt einsatz={einsatz} piloten={ctx.piloten} geraete={ctx.geraete} nurAnsicht={!rechte.bearbeiten} darfNachtrag={rechte.nachtrag} adminBearbeitung={adminModus} />
              <AenderungListe einsatz={einsatz} />
            </>
          )}

          <div className="flex justify-between gap-2">
            {aktiv > 1 ? (
              <Button variant="secondary" icon={<ArrowLeft size={18} />} onClick={() => geheZu(aktiv - 1)}>
                Zurück
              </Button>
            ) : (
              <span />
            )}
            {aktiv < 8 && (
              <Button onClick={() => geheZu(aktiv + 1)}>
                Weiter: {liste[aktiv].titel} <ArrowRight size={18} />
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="hidden print:block">
        <EinsatzProtokoll einsatz={einsatz} vorlage={vorlage} org={ctx.org} piloten={ctx.piloten} geraete={ctx.geraete} />
      </div>

      <AenderungDialog
        offen={adminDialog}
        onClose={() => setAdminDialog(false)}
        onStart={(kommentar) =>
          starteAdminBearbeitung(einsatz.id, {
            kommentar,
            autor: ich ? mitgliedName(ich) : 'Lokaler Benutzer',
            userId: ich?.userId,
          })
        }
      />

      <Modal
        open={loeschen}
        onClose={() => setLoeschen(false)}
        title="Einsatz löschen?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLoeschen(false)}>
              Abbrechen
            </Button>
            <Button
              variant="danger"
              icon={<Trash2 size={18} />}
              disabled={abgeschlossen && !bestaetigt}
              onClick={async () => {
                await loescheEinsatz(einsatz.id, { endgueltig: abgeschlossen, alleMaengel })
                nav('/einsaetze', { replace: true })
              }}
            >
              Endgültig löschen
            </Button>
          </>
        }
      >
        <LoeschInhalt einsatz={einsatz} ctx={ctx} alleMaengel={alleMaengel} setAlleMaengel={setAlleMaengel} bestaetigt={bestaetigt} setBestaetigt={setBestaetigt} />
      </Modal>
    </>
  )
}

/** Inhalt des Lösch-Dialogs: was mit dem Einsatz wegfällt */
function LoeschInhalt({
  einsatz,
  ctx,
  alleMaengel,
  setAlleMaengel,
  bestaetigt,
  setBestaetigt,
}: {
  einsatz: Einsatz
  ctx: Ctx
  alleMaengel: boolean
  setAlleMaengel: (v: boolean) => void
  bestaetigt: boolean
  setBestaetigt: (v: boolean) => void
}) {
  const f = loeschFolgen(einsatz, ctx.geraete, ctx.piloten, ctx.maengel)
  const abgeschlossen = einsatz.status === 'abgeschlossen'
  return (
    <div className="flex flex-col gap-3 text-anthrazit">
      {abgeschlossen && (
        <p className="rounded-md border-2 border-fehler bg-fehler-bg p-3 font-semibold text-fehler">
          Dieser Einsatz ist abgeschlossen und unterschrieben. Löschen entfernt ihn endgültig für alle Benutzer – auch aus Flugbuch, Auswertung und
          Protokollen.
        </p>
      )}
      <p>Der Einsatz mit allen Checklisten-Antworten, Flügen, Ereignissen und Unterschriften wird gelöscht. Dies kann nicht rückgängig gemacht werden.</p>
      {f.fluege > 0 ? (
        <div className="rounded-md border border-linie bg-flaeche p-3 text-sm">
          <p className="font-semibold">
            Es entfallen {f.fluege} Flug/Flüge mit {formatStunden(f.minuten)}:
          </p>
          <ul className="mt-1 list-disc pl-5">
            {f.geraete.map((g) => (
              <li key={'g' + g.name}>
                Gerät {g.name}: −{formatStunden(g.minuten)} Betriebsstunden
              </li>
            ))}
            {f.akkus.map((a) => (
              <li key={'a' + a.name}>
                {a.name}: −{a.zyklen} Zyklus/Zyklen
              </li>
            ))}
            {f.piloten.map((p) => (
              <li key={'p' + p.name}>
                Pilot {p.name}: −{formatStunden(p.minuten)} Flugstunden ({p.fluege} Flug/Flüge)
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-gray-600">Der Einsatz enthält keine abgeschlossenen Flüge – Flugstunden und Akkuzyklen ändern sich nicht.</p>
      )}
      {f.maengel > 0 && (
        <Checkbox
          checked={alleMaengel}
          onChange={setAlleMaengel}
          label={`Auch alle ${f.maengel} Mängel aus diesem Einsatz löschen`}
          hint="Sonst werden nur offene Mängel aus der Nachkontrolle eines nicht abgeschlossenen Einsatzes entfernt; echte Schäden bleiben am Gerät bestehen."
        />
      )}
      {abgeschlossen && <Checkbox checked={bestaetigt} onChange={setBestaetigt} label="Ich will diesen abgeschlossenen Einsatz endgültig löschen." />}
    </div>
  )
}
