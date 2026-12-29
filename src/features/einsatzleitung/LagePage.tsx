import { ArrowLeft, MapPin, Pencil, PencilRuler, Plus, RotateCcw, Square, Trash2, Undo2 } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Button, cx, EmptyState, Modal, Segmented } from '../../components/ui'
import type { Einsatzleiter, GeoPunkt, Lage, LageGeometrie, LageObjekt } from '../../db/types'
import { fmtDatumZeit } from '../../lib/format'
import { useOrg } from '../../lib/useOrg'
import { useMitgliedschaft } from '../auth/kontext'
import { istEigenerEinsatz } from '../auth/logik'
import { AuftraegeReiter } from './AuftraegeReiter'
import { AuftragDialog, LEERER_AUFTRAG, type AuftragEntwurf } from './AuftragDialog'
import { useBeschriftung } from './beschriftung'
import { einsatzleiterSetzen, lageBeenden, lageReaktivieren, objektSpeichern, positionSetzen, useAkteur, useAuftraege, useLage, useLageObjekte, useLageRechte, useLageTeams } from './data'
import { Fehler } from './Fehler'
import { FotosReiter } from './FotosReiter'
import { GebietDialog } from './GebietDialog'
import { koordinatenParsen } from './koordinaten'
import { KoordinatenEingabe } from './KoordinatenEingabe'
import { DetailsDialog, LageBearbeitenDialog } from './LageDialoge'
import { LageKarte, type FormBearbeitung, type KartenModus } from './LageKarte'
import { LeiterFeld, useKandidaten } from './LeiterFeld'
import { MAX_POLYGON_PUNKTE, punktEntfernen, type LageRechte, type LageTeam } from './logik'
import { MeinTeam } from './MeinTeam'
import { ObjektDialog } from './ObjektDialog'
import { TagebuchReiter } from './TagebuchReiter'
import { AUTO_HINWEIS, TeamDialog } from './TeamDialog'
import { TeamsReiter } from './TeamsReiter'
import { dauerText, useAktion, useUhr } from './ui'
import { WetterChip } from './WetterChip'

export function LagePage() {
  const { lageId } = useParams()
  const org = useOrg()
  const lage = useLage(lageId)
  if (lage === undefined || !org) return null
  if (lage === null || lage.orgId !== org.id) {
    return (
      <div className="p-4">
        <EmptyState
          title="Lage nicht gefunden"
          action={
            <Link to="/einsatzleitung" className="font-semibold text-rot-700 underline">
              Zur Übersicht
            </Link>
          }
        />
      </div>
    )
  }
  return <Ansicht key={lage.id} lage={lage} />
}

type Reiter = 'mein' | 'teams' | 'auftraege' | 'tagebuch' | 'fotos'

function Ansicht({ lage }: { lage: Lage }) {
  const rechte = useLageRechte(lage)
  const teams = useLageTeams(lage.id) ?? []
  const objekte = useLageObjekte(lage.id) ?? []
  const auftraege = useAuftraege(lage.id) ?? []
  const mitgliedschaft = useMitgliedschaft()
  const hinweis = (useLocation().state as { hinweis?: string } | null)?.hinweis

  // Eigene Teams: Pilot/Anleger des Einsatzes; ohne Konten (lokaler Modus) jedes angemeldete Team
  const eigeneTeams = teams.filter((t) =>
    mitgliedschaft
      ? !!t.einsatz && istEigenerEinsatz(t.einsatz, { userId: mitgliedschaft.userId, pilotId: mitgliedschaft.pilotId })
      : !t.extern && t.status !== 'abgemeldet',
  )
  const eigene = new Set(eigeneTeams.map((t) => t.einsatzId))
  const mitMeinTeam = lage.status === 'aktiv' && rechte.melden && eigeneTeams.length > 0

  const [gewaehlt, setReiter] = useState<Reiter>()
  const standard: Reiter = mitMeinTeam && mitgliedschaft && !rechte.fuehren ? 'mein' : 'teams'
  const reiter = gewaehlt === 'mein' && !mitMeinTeam ? 'teams' : (gewaehlt ?? standard)

  const [modus, setModusRoh] = useState<KartenModus>('ansicht')
  const [entwurf, setEntwurf] = useState<GeoPunkt[]>([])
  const [neu, setNeu] = useState<LageGeometrie>()
  const [auftrag, setAuftrag] = useState<AuftragEntwurf>()
  const [objektId, setObjektId] = useState<string>()
  const [eigenePosition, setEigenePosition] = useState<GeoPunkt>()
  const positionMerken = useCallback((p: GeoPunkt) => setEigenePosition(p), [])

  const [punktWeg, setPunktWeg] = useState<'karte' | 'koordinaten'>('karte')
  const [koordinaten, setKoordinaten] = useState('')
  const [zeigen, setZeigen] = useState<GeoPunkt>()
  const eingegeben = punktWeg === 'koordinaten' ? koordinatenParsen(koordinaten).punkt : undefined

  const wer = useAkteur()
  const [form, setForm] = useState<FormBearbeitung>()
  const formAktion = useAktion()
  /** Befunde darf auch der Ersteller ändern (der Server prüft das ebenfalls) */
  const darfBearbeiten = (o: LageObjekt) => rechte.fuehren || (rechte.melden && o.art === 'befund' && !!wer.userId && o.erstelltVon === wer.userId)

  const [beschriftung, setBeschriftung] = useBeschriftung()
  const darfPosition = (t: LageTeam) => lage.status === 'aktiv' && t.status !== 'abgemeldet' && (rechte.fuehren || (rechte.melden && eigene.has(t.einsatzId)))
  const [teamDialog, setTeamDialog] = useState<string>()
  /** Position ändern durch Ziehen: Team-Schlüssel und neuer, noch nicht gespeicherter Punkt */
  const [zug, setZug] = useState<{ id: string; punkt?: GeoPunkt; neu?: boolean }>()
  const zugTeam = teams.find((t) => t.einsatzId === zug?.id)
  const dialogTeam = teams.find((t) => t.einsatzId === teamDialog)

  // Zeichnen/Ändern nur, solange das Recht besteht (Lage könnte währenddessen beendet werden)
  const aktiverModus: KartenModus =
    modus === 'form'
      ? form && darfBearbeiten(form.objekt)
        ? 'form'
        : 'ansicht'
      : modus === 'team'
        ? zugTeam && darfPosition(zugTeam)
          ? 'team'
          : 'ansicht'
        : rechte.fuehren
          ? modus
          : 'ansicht'
  const setModus = (m: KartenModus) => {
    if (m !== 'form') setForm(undefined)
    if (m !== 'team') setZug(undefined)
    formAktion.setFehler('')
    setModusRoh(m)
    setEntwurf([])
    setKoordinaten('')
    setPunktWeg('karte')
    if (m !== 'ansicht') window.scrollTo({ top: 0 })
  }
  const punktGesetzt = (p: GeoPunkt) => {
    if (aktiverModus === 'team') {
      setZug((z) => z && { ...z, punkt: p, neu: true })
    } else if (aktiverModus === 'punkt') {
      // bei der Koordinateneingabe setzt ein Tippen auf die Karte nichts
      if (punktWeg !== 'karte') return
      setNeu({ typ: 'punkt', ...p })
      setModus('ansicht')
    } else setEntwurf((e) => (e.length < MAX_POLYGON_PUNKTE ? [...e, p] : e))
  }
  const objekt = objekte.find((o) => o.id === objektId)
  const gebietZeigen = (o: LageObjekt) => setObjektId(o.id)
  const formStarten = (o: LageObjekt) => {
    setObjektId(undefined)
    setForm({ objekt: o, geometrie: o.geometrie })
    setModus('form')
  }
  const zugStarten = (t: LageTeam) => {
    setTeamDialog(undefined)
    // ohne Position: am Lagemittelpunkt beginnen bzw. auf die Karte tippen
    setZug({ id: t.einsatzId, punkt: t.position ? { lat: t.position.lat, lng: t.position.lng } : lage.mittelpunkt })
    setModus('team')
  }
  const zugSpeichern = async () => {
    const p = zug?.punkt
    if (!zug || !p) return
    if (await formAktion.ausfuehren(() => positionSetzen(lage.id, zug.id, p, wer))) setModus('ansicht')
  }
  const formAendern = (teil: Partial<FormBearbeitung>) => setForm((f) => f && { ...f, ...teil })
  const formSpeichern = async () => {
    if (!form) return
    const ok = await formAktion.ausfuehren(() => {
      // aktueller Stand (andere könnten inzwischen Name/Notiz geändert haben), nur die Geometrie ersetzen
      const o = objekte.find((x) => x.id === form.objekt.id) ?? form.objekt
      return objektSpeichern({ id: o.id, lageId: o.lageId, art: o.art, name: o.name, notiz: o.notiz, farbe: o.farbe, symbol: o.symbol, geometrie: form.geometrie }, wer)
    })
    if (ok) setModus('ansicht')
  }

  const reiterListe: { id: Reiter; label: string }[] = [
    ...(mitMeinTeam ? [{ id: 'mein' as const, label: 'Mein Team' }] : []),
    { id: 'teams', label: 'Teams' },
    { id: 'auftraege', label: 'Aufträge' },
    { id: 'tagebuch', label: 'Tagebuch' },
    { id: 'fotos', label: 'Fotos' },
  ]

  return (
    <div className="flex flex-col lg:h-screen">
      <Kopf versteckt={aktiverModus !== 'ansicht'} lage={lage} teams={teams} objekte={objekte} rechte={rechte} onAuftrag={() => setAuftrag(LEERER_AUFTRAG)} onMarkierung={() => setModus('punkt')} onGebiet={() => setModus('gebiet')} />
      <Fehler text={hinweis} />
      {rechte.nachbearbeiten && (
        <p role="note" className="border-b border-amber-200 bg-warn-bg px-3 py-1 text-sm font-semibold text-warn">
          Beendete Lage – Änderungen werden im Tagebuch als Nachbearbeitung vermerkt.
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section aria-label="Lagekarte" className={cx('relative isolate z-0 min-h-56 shrink-0 lg:h-auto lg:min-w-0 lg:flex-1 lg:shrink', aktiverModus === 'ansicht' ? 'h-[36vh]' : aktiverModus === 'punkt' && punktWeg === 'koordinaten' ? 'h-[76vh]' : 'h-[62vh]')}
          data-testid="lagekarte">
          <LageKarte
            mitte={lage.mittelpunkt}
            objekte={objekte}
            teams={teams}
            modus={aktiverModus}
            entwurf={entwurf}
            eigene={eigenePosition}
            vorschau={eingegeben}
            zeigen={zeigen}
            form={form}
            onForm={formAendern}
            onPunkt={punktGesetzt}
            onObjekt={gebietZeigen}
            beschriftung={beschriftung}
            teamZug={zug && zugTeam ? { team: zugTeam, punkt: zug.punkt } : undefined}
            onTeam={(t) => setTeamDialog(t.einsatzId)}
          />
          {aktiverModus === 'ansicht' && (
            <button
              type="button"
              role="switch"
              aria-checked={beschriftung}
              onClick={() => setBeschriftung(!beschriftung)}
              className="absolute right-2 top-2 z-[1000] flex min-h-11 items-center gap-2 rounded-lg border border-linie bg-white px-3 text-sm font-semibold shadow-lg"
            >
              Beschriftungen
              <span aria-hidden="true" className={cx('relative h-6 w-11 shrink-0 rounded-full transition-colors', beschriftung ? 'bg-ok' : 'bg-gray-400')}>
                <span className={cx('absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition-transform', beschriftung && 'translate-x-5')} />
              </span>
            </button>
          )}
          {aktiverModus === 'team' && zugTeam && (
            <div className="absolute left-14 right-2 top-2 z-[1000] flex flex-col gap-2 rounded-lg border border-linie bg-white p-2 shadow-lg">
              <p className="break-words text-sm font-semibold" role="status">
                „{zugTeam.teamName}“: Marker an die neue Stelle ziehen oder auf die Karte tippen.
              </p>
              {!zugTeam.extern && <p className="text-xs text-gray-600">{AUTO_HINWEIS}</p>}
              <div className="flex flex-wrap gap-2">
                <Button disabled={formAktion.laeuft || !zug?.neu} onClick={() => void zugSpeichern()}>
                  Speichern
                </Button>
                <Button variant="secondary" onClick={() => setModus('ansicht')}>
                  Abbrechen
                </Button>
              </div>
              <Fehler text={formAktion.fehler} />
            </div>
          )}
          {aktiverModus === 'form' && form && (
            <div className="absolute left-14 right-2 top-2 z-[1000] flex flex-col gap-2 rounded-lg border border-linie bg-white p-2 shadow-lg">
              <p className="break-words text-sm font-semibold" role="status">
                {form.geometrie.typ === 'punkt'
                  ? `„${form.objekt.name}“: Markierung an die neue Stelle ziehen.`
                  : `Eckpunkte ziehen. „+“ fügt einen Punkt ein, Eckpunkt antippen wählt ihn aus (${form.geometrie.punkte.length} Punkte).`}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button disabled={formAktion.laeuft} onClick={() => void formSpeichern()}>
                  Speichern
                </Button>
                <Button variant="secondary" onClick={() => setModus('ansicht')}>
                  Abbrechen
                </Button>
                {form.geometrie.typ === 'polygon' && form.auswahl !== undefined && (
                  <Button
                    variant="secondary"
                    icon={<Trash2 size={18} />}
                    disabled={form.geometrie.punkte.length <= 3}
                    onClick={() => {
                      if (form.geometrie.typ !== 'polygon') return
                      formAendern({ geometrie: { typ: 'polygon', punkte: punktEntfernen(form.geometrie.punkte, form.auswahl!) }, auswahl: undefined })
                    }}
                  >
                    Punkt entfernen
                  </Button>
                )}
              </div>
              <Fehler text={formAktion.fehler} />
            </div>
          )}
          {(aktiverModus === 'punkt' || aktiverModus === 'gebiet') && (
            <div data-kartenleiste className="absolute left-14 right-2 top-2 z-[1000] flex max-h-[75%] flex-col gap-2 overflow-y-auto rounded-lg border border-linie bg-white p-2 shadow-lg">
              {aktiverModus === 'punkt' && (
                <Segmented
                  label="Punkt setzen"
                  value={punktWeg}
                  onChange={setPunktWeg}
                  options={[
                    { value: 'karte', label: 'Auf Karte tippen' },
                    { value: 'koordinaten', label: 'Koordinaten eingeben' },
                  ]}
                />
              )}
              {aktiverModus === 'punkt' && punktWeg === 'koordinaten' ? (
                <KoordinatenEingabe wert={koordinaten} onChange={setKoordinaten} />
              ) : (
                <p className="text-sm font-semibold" role="status">
                  {aktiverModus === 'punkt' ? 'Auf die Karte tippen, um die Markierung zu setzen.' : `Eckpunkte antippen – bisher ${entwurf.length} (mindestens 3).`}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {aktiverModus === 'gebiet' && (
                  <>
                    <Button
                      disabled={entwurf.length < 3}
                      onClick={() => {
                        setNeu({ typ: 'polygon', punkte: entwurf })
                        setModus('ansicht')
                      }}
                    >
                      Fertig
                    </Button>
                    <Button variant="secondary" icon={<Undo2 size={18} />} disabled={!entwurf.length} onClick={() => setEntwurf((e) => e.slice(0, -1))}>
                      Letzten Punkt entfernen
                    </Button>
                  </>
                )}
                {aktiverModus === 'punkt' && punktWeg === 'koordinaten' && (
                  <Button
                    disabled={!eingegeben}
                    onClick={() => {
                      if (!eingegeben) return
                      setNeu({ typ: 'punkt', ...eingegeben })
                      setModus('ansicht')
                    }}
                  >
                    Weiter
                  </Button>
                )}
                <Button variant="secondary" onClick={() => setModus('ansicht')}>
                  Abbrechen
                </Button>
              </div>
            </div>
          )}
        </section>

        <section className="flex min-h-0 flex-col border-linie bg-white lg:w-[340px] lg:shrink-0 xl:w-[400px] lg:border-l">
          <div role="tablist" className="flex border-b-2 border-linie">
            {reiterListe.map((r) => (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={reiter === r.id}
                onClick={() => setReiter(r.id)}
                className={cx('-mb-0.5 min-h-12 flex-auto border-b-4 px-1 text-sm font-bold', reiter === r.id ? 'border-rot-700 text-rot-700' : 'border-transparent')}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" className="min-h-0 flex-1 p-3 lg:overflow-y-auto">
            {/* bleibt eingehängt, damit „Position automatisch senden“ beim Reiterwechsel weiterläuft */}
            {mitMeinTeam && (
              <div className={cx(reiter !== 'mein' && 'hidden')}>
                <MeinTeam lageId={lage.id} teams={eigeneTeams} auftraege={auftraege} objekte={objekte} rechte={rechte} onGebiet={gebietZeigen} onPosition={positionMerken} onPositionAendern={(t) => setTeamDialog(t.einsatzId)} />
              </div>
            )}
            {reiter === 'teams' && <TeamsReiter lage={lage} teams={teams} rechte={rechte} darfPosition={darfPosition} onPosition={(t) => setTeamDialog(t.einsatzId)} />}
            {reiter === 'auftraege' && (
              <AuftraegeReiter
                auftraege={auftraege}
                objekte={objekte}
                teams={teams}
                eigene={eigene}
                rechte={rechte}
                onGebiet={gebietZeigen}
                onBearbeiten={(a) =>
                  setAuftrag({ id: a.id, einsatzId: a.einsatzId ?? '', gebietId: a.gebietId ?? '', art: a.art, prioritaet: a.prioritaet, hinweise: a.hinweise ?? '' })
                }
              />
            )}
            {reiter === 'tagebuch' && <TagebuchReiter lageId={lage.id} darfMelden={rechte.melden} />}
            {reiter === 'fotos' && <FotosReiter lageId={lage.id} objekte={objekte} darfMelden={rechte.melden} darfHochladen={lage.status === 'aktiv'} />}
          </div>
        </section>
      </div>

      {dialogTeam && aktiverModus === 'ansicht' && (
        <TeamDialog
          key={dialogTeam.einsatzId}
          lageId={lage.id}
          team={dialogTeam}
          darfPosition={darfPosition(dialogTeam)}
          onKarte={() => zugStarten(dialogTeam)}
          onGespeichert={setZeigen}
          onClose={() => setTeamDialog(undefined)}
        />
      )}
      {objekt && (
        <GebietDialog
          key={objekt.id}
          objekt={objekt}
          auftraege={auftraege}
          teams={teams}
          darfLoeschen={rechte.fuehren}
          darfBearbeiten={aktiverModus === 'ansicht' && darfBearbeiten(objekt)}
          alleArten={rechte.fuehren}
          onForm={() => formStarten(objekt)}
          onVerschoben={setZeigen}
          onClose={() => setObjektId(undefined)}
        />
      )}
      {neu && (
        <ObjektDialog
          lageId={lage.id}
          geometrie={neu}
          objekte={objekte}
          onClose={() => setNeu(undefined)}
          onGespeichert={(o) => {
            setNeu(undefined)
            if (o.geometrie.typ === 'punkt') setZeigen({ lat: o.geometrie.lat, lng: o.geometrie.lng })
            if (o.geometrie.typ === 'polygon') setAuftrag((a) => a && { ...a, gebietId: o.id })
          }}
        />
      )}
      {/* während das Gebiets-Popup offen ist ausgeblendet; der Entwurf bleibt erhalten */}
      {auftrag && rechte.fuehren && aktiverModus === 'ansicht' && !neu && !objekt && (
        <AuftragDialog
          lageId={lage.id}
          entwurf={auftrag}
          onChange={setAuftrag}
          teams={teams}
          nachbearbeiten={rechte.nachbearbeiten}
          gebiete={objekte.filter((o) => o.geometrie.typ === 'polygon')}
          onZeichnen={() => setModus('gebiet')}
          onGebiet={gebietZeigen}
          onClose={() => setAuftrag(undefined)}
        />
      )}
    </div>
  )
}

function Dauer({ lage }: { lage: Lage }) {
  const jetzt = useUhr(1000)
  const ende = lage.ende ? Date.parse(lage.ende) : jetzt
  return (
    <div className="border-l border-white/20 pl-3">
      <div className="text-lg font-bold tabular-nums" data-testid="dauer">
        {dauerText(ende - Date.parse(lage.beginn))}
      </div>
      <div className="text-xs text-gray-300">seit {fmtDatumZeit(lage.beginn)}</div>
    </div>
  )
}

const KOPF_KNOPF = '!border-white/30 !bg-white/10 !text-white hover:!bg-white/20'

function Kopf({
  versteckt,
  lage,
  teams,
  objekte,
  rechte,
  onAuftrag,
  onMarkierung,
  onGebiet,
}: {
  /** am Handy beim Zeichnen ausgeblendet */
  versteckt: boolean
  lage: Lage
  teams: LageTeam[]
  objekte: LageObjekt[]
  rechte: LageRechte
  onAuftrag: () => void
  onMarkierung: () => void
  onGebiet: () => void
}) {
  const wer = useAkteur()
  const [beenden, setBeenden] = useState(false)
  const [leiter, setLeiter] = useState<Einsatzleiter>()
  const [details, setDetails] = useState(false)
  const [bearbeiten, setBearbeiten] = useState(false)
  const kandidaten = useKandidaten()
  const { fehler, laeuft, ausfuehren, setFehler } = useAktion()
  const leiterName = `${lage.einsatzleiter.name}${lage.einsatzleiter.extern ? ' (extern)' : ''}`
  const schliessen = () => {
    setBeenden(false)
    setLeiter(undefined)
    setFehler('')
  }
  return (
    <header className={cx('shrink-0 flex-wrap items-center gap-x-4 gap-y-2 bg-dunkel px-3 py-2 text-white', versteckt ? 'hidden lg:flex' : 'flex')}>
      <Link to="/einsatzleitung" aria-label="Zur Übersicht" className="flex min-h-11 min-w-11 items-center justify-center rounded-md hover:bg-white/10">
        <ArrowLeft size={22} />
      </Link>
      <div className="flex min-w-0 flex-1 basis-40 items-center gap-1">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold leading-tight">
            <button type="button" title="Einsatzdetails" className="min-h-11 max-w-full break-words text-left underline decoration-dotted underline-offset-4" onClick={() => setDetails(true)}>
              {lage.name}
            </button>
          </h1>
          <p className="break-words text-xs text-gray-300">{[lage.details?.einsatzart, lage.ort, lage.status === 'beendet' && 'Beendet'].filter(Boolean).join(' · ')}</p>
        </div>
        {rechte.fuehren && (
          <button type="button" aria-label="Lage bearbeiten" title="Lage bearbeiten" className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-white/30 hover:bg-white/20" onClick={() => setBearbeiten(true)}>
            <Pencil size={18} />
          </button>
        )}
      </div>
      <Dauer lage={lage} />
      {lage.status === 'aktiv' && <WetterChip mittelpunkt={lage.mittelpunkt} teams={teams} objekte={objekte} />}
      <div className="min-w-0 flex-1 basis-0 border-l border-white/20 pl-3 lg:flex-none lg:basis-auto">
        <div className="text-xs text-gray-300">Einsatzleiter Drohnen</div>
        {rechte.fuehren ? (
          <button type="button" className="min-h-11 break-words text-left text-sm font-bold underline" onClick={() => setLeiter(lage.einsatzleiter)}>
            {leiterName}
          </button>
        ) : (
          <div className="break-words text-sm font-bold">{leiterName}</div>
        )}
      </div>
      {(rechte.fuehren || rechte.reaktivieren) && (
        <div className="grid w-full grid-cols-2 gap-2 max-sm:order-2 max-sm:[&>button]:px-2 max-sm:[&>button]:text-sm sm:flex sm:flex-wrap xl:w-auto">
          {rechte.fuehren && (
            <>
              <Button icon={<Plus size={18} />} onClick={onAuftrag}>
                Auftrag erteilen
              </Button>
              <Button variant="secondary" className={KOPF_KNOPF} icon={<MapPin size={18} />} onClick={onMarkierung}>
                Markierung
              </Button>
              <Button variant="secondary" className={KOPF_KNOPF} icon={<PencilRuler size={18} />} onClick={onGebiet}>
                Gebiet zeichnen
              </Button>
              {lage.status === 'aktiv' && (
                <Button variant="secondary" className={KOPF_KNOPF} icon={<Square size={18} />} onClick={() => setBeenden(true)}>
                  Lage beenden
                </Button>
              )}
            </>
          )}
          {rechte.reaktivieren && (
            <Button variant="secondary" className={KOPF_KNOPF} icon={<RotateCcw size={18} />} disabled={laeuft} onClick={() => void ausfuehren(() => lageReaktivieren(lage.id, wer))}>
              Lage wieder aktivieren
            </Button>
          )}
        </div>
      )}
      {!beenden && !leiter && fehler && (
        <div className="w-full">
          <Fehler text={fehler} />
        </div>
      )}

      <div className="text-anthrazit">
        {details && <DetailsDialog lage={lage} darfBearbeiten={rechte.fuehren} onClose={() => setDetails(false)} />}
        {bearbeiten && rechte.fuehren && <LageBearbeitenDialog lage={lage} rechte={rechte} onClose={() => setBearbeiten(false)} />}
        <Modal
          open={beenden}
          onClose={schliessen}
          title="Lage beenden?"
          footer={
            <>
              <Button variant="secondary" onClick={schliessen}>
                Abbrechen
              </Button>
              <Button variant="danger" disabled={laeuft} onClick={async () => (await ausfuehren(() => lageBeenden(lage.id, wer))) && schliessen()}>
                Lage beenden
              </Button>
            </>
          }
        >
          <p>Danach sind keine Meldungen und Aufträge mehr möglich. Nur ein Administrator kann die Lage wieder aktivieren.</p>
          <Fehler text={fehler} />
        </Modal>
        <Modal
          open={!!leiter}
          onClose={schliessen}
          title="Einsatzleitung übergeben"
          footer={
            <>
              <Button variant="secondary" onClick={schliessen}>
                Abbrechen
              </Button>
              <Button
                disabled={laeuft || !leiter?.name.trim()}
                onClick={async () => leiter && (await ausfuehren(() => einsatzleiterSetzen(lage.id, leiter, wer))) && schliessen()}
              >
                Übergeben
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            {leiter && <LeiterFeld wert={leiter} onChange={setLeiter} kandidaten={kandidaten} />}
            <Fehler text={fehler} />
          </div>
        </Modal>
      </div>
    </header>
  )
}
