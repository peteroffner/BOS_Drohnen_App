import { LocateFixed, MapPin } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Checkbox, cx, Modal, Select, TextInput } from '../../components/ui'
import type { Auftrag, GeoPunkt, LageObjekt, TeamStatus } from '../../db/types'
import { fmtZeit } from '../../lib/format'
import { AuftragKarte, erlaubteStatus } from './AuftraegeReiter'
import { FOTOS_VERFUEGBAR, fotoHochladen, objektSpeichern, positionSenden, teamStatusSetzen, useAkteur } from './data'
import { Fehler } from './Fehler'
import { FotoKnopf } from './FotosReiter'
import { LageFehler, MAX_NAME, TEAM_STATUS_LABEL, type LageRechte, type LageTeam } from './logik'
import { fehlerText, positionText, useAktion } from './ui'

const KNOEPFE: { status: TeamStatus; label: string }[] = [
  { status: 'bereit', label: 'Bereit' },
  { status: 'fliegt', label: 'Start' },
  { status: 'landet', label: 'Gelandet' },
  { status: 'akku', label: 'Akku tauschen' },
]
const AUTO_MS = 60_000
/** Mindestabstand zwischen zwei manuellen Meldungen */
const SPERRE_MS = 10_000

type Ort = GeoPunkt & { genauigkeitM?: number }

function ortHolen(): Promise<Ort> {
  return new Promise((ok, fehler) => {
    if (!('geolocation' in navigator)) return fehler(new Error('Dieses Gerät unterstützt keine Standortbestimmung.'))
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, genauigkeitM: p.coords.accuracy }),
      (e) => fehler(new Error(e.code === e.PERMISSION_DENIED ? 'Standortzugriff verweigert – bitte im Browser erlauben.' : 'Position konnte nicht ermittelt werden.')),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
    )
  })
}

export function MeinTeam({
  lageId,
  teams,
  auftraege,
  objekte,
  rechte,
  onGebiet,
  onPosition,
  onPositionAendern,
}: {
  lageId: string
  /** die eigenen Teams (nicht leer) */
  teams: LageTeam[]
  auftraege: Auftrag[]
  objekte: LageObjekt[]
  rechte: LageRechte
  onGebiet: (o: LageObjekt) => void
  onPosition: (p: GeoPunkt) => void
  onPositionAendern: (t: LageTeam) => void
}) {
  const wer = useAkteur()
  const [wahl, setWahl] = useState('')
  const team = teams.find((t) => t.einsatzId === wahl) ?? teams.find((t) => t.status !== 'abgemeldet') ?? teams[0]
  const { fehler, laeuft, ausfuehren } = useAktion()
  /** einsatzId, für die automatisch gesendet wird – gilt nie für ein anderes Team */
  const [autoFuer, setAutoFuer] = useState('')
  const [autoFehler, setAutoFehler] = useState('')
  const [gesperrt, setGesperrt] = useState(false)
  const [befund, setBefund] = useState(false)
  const sperre = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(sperre.current), [])

  const einsatzId = team.einsatzId
  const abgemeldet = team.status === 'abgemeldet'
  // nach dem Abmelden bzw. Teamwechsel muss neu eingeschaltet werden
  if (autoFuer && (autoFuer !== einsatzId || abgemeldet)) setAutoFuer('')
  const auto = autoFuer === einsatzId && !abgemeldet

  const senden = useCallback(
    async (nochGueltig: () => boolean) => {
      const p = await ortHolen()
      // nach dem Ausschalten / Verlassen nichts mehr senden
      if (!nochGueltig()) return
      await positionSenden(lageId, einsatzId, p, wer)
      onPosition(p)
    },
    [lageId, einsatzId, wer, onPosition],
  )

  // Ref, damit ein neuer Akteur/Callback den Takt nicht neu startet
  const sendenRef = useRef(senden)
  useEffect(() => {
    sendenRef.current = senden
  })

  const autoAktiv = auto && rechte.melden
  useEffect(() => {
    if (!autoAktiv) return
    let aktiv = true
    const lauf = () =>
      sendenRef.current(() => aktiv).then(
        () => aktiv && setAutoFehler(''),
        (e: unknown) => aktiv && setAutoFehler(e instanceof Error ? e.message : fehlerText(e)),
      )
    void lauf()
    const t = window.setInterval(() => void lauf(), AUTO_MS)
    return () => {
      aktiv = false
      window.clearInterval(t)
    }
  }, [autoAktiv, einsatzId])

  const einmal = () => {
    setGesperrt(true)
    sperre.current = window.setTimeout(() => setGesperrt(false), SPERRE_MS)
    void ausfuehren(async () => {
      try {
        await senden(() => true)
      } catch (e) {
        if (e instanceof Error) setAutoFehler(e.message)
        else throw e
        return
      }
      setAutoFehler('')
    })
  }

  const meine = auftraege.filter((a) => a.einsatzId === einsatzId && a.status !== 'erledigt' && a.status !== 'abgebrochen')

  return (
    <div className="flex flex-col gap-3" data-testid="mein-team">
      {teams.length > 1 ? (
        <Select
          label="Mein Team"
          value={einsatzId}
          onChange={(e) => setWahl(e.target.value)}
          options={teams.map((t) => ({ value: t.einsatzId, label: t.teamName }))}
        />
      ) : (
        <h3 className="break-words font-bold">{team.teamName}</h3>
      )}
      <p className="text-sm text-gray-600">
        Status: <strong className="text-anthrazit">{TEAM_STATUS_LABEL[team.status]}</strong>
        {team.position?.zeit && ` · ${team.position.quelle === 'manuell' ? positionText(team.position, fmtZeit) : `Position gesendet ${fmtZeit(team.position.zeit)}`}`}
      </p>

      {meine.length === 0 && <p className="text-sm text-gray-600">Derzeit kein offener Auftrag.</p>}
      {meine.map((a) => (
        <AuftragKarte
          key={a.id}
          auftrag={a}
          gebiet={objekte.find((o) => o.id === a.gebietId)}
          teamName={team.teamName}
          // hier nur die Meldungen des Teams; Führende ändern alle Status unter „Aufträge“
          erlaubt={erlaubteStatus({ ...rechte, fuehren: false }, true)}
          onGebiet={onGebiet}
        />
      ))}

      {rechte.melden && !abgemeldet && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {KNOEPFE.map((k) => (
              <button
                key={k.status}
                type="button"
                aria-pressed={team.status === k.status}
                disabled={laeuft || (!!team.flug && (k.status === 'bereit' || k.status === 'akku'))}
                // ohne Flug im Einsatz bliebe „Landet“ für immer stehen → gelandet heißt dann bereit
                onClick={() => void ausfuehren(() => teamStatusSetzen(lageId, einsatzId, k.status === 'landet' && !team.flug ? 'bereit' : k.status, wer))}
                className={cx(
                  'min-h-14 rounded-lg border-2 text-base font-bold disabled:opacity-40',
                  team.status === k.status ? 'border-ok bg-ok text-white' : 'border-anthrazit bg-white text-anthrazit',
                )}
              >
                {k.label}
              </button>
            ))}
          </div>
          {team.flug && <p className="text-sm text-gray-600">Laut Einsatz läuft ein Flug – die Landung bitte dort eintragen.</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" className="min-h-14" icon={<LocateFixed size={20} />} disabled={laeuft || gesperrt} onClick={einmal}>
              Position senden
            </Button>
            <Button className="min-h-14" onClick={() => setBefund(true)}>
              Befund melden (Foto)
            </Button>
          </div>
          <Button variant="secondary" className="min-h-14" icon={<MapPin size={20} />} onClick={() => onPositionAendern(team)}>
            Position ändern
          </Button>
          <Checkbox
            checked={auto}
            onChange={(an) => setAutoFuer(an ? einsatzId : '')}
            label="Position automatisch senden"
            hint="Alle 60 Sekunden, nur solange diese Seite geöffnet ist. Gesendet wird der Standort Ihres Geräts, nicht der Drohne."
          />
        </>
      )}
      <Fehler text={fehler || autoFehler} />
      {befund && <BefundDialog lageId={lageId} teamName={team.teamName} onClose={() => setBefund(false)} />}
    </div>
  )
}

/** Befund an der aktuellen Position, optional mit Foto (Tagebuch-Eintrag entsteht automatisch) */
function BefundDialog({ lageId, teamName, onClose }: { lageId: string; teamName: string; onClose: () => void }) {
  const wer = useAkteur()
  const [name, setName] = useState('')
  const [foto, setFoto] = useState<File>()
  /** Befund gespeichert, aber Foto fehlgeschlagen – dann nur noch das Foto wiederholen */
  const [objektId, setObjektId] = useState<string>()
  const { fehler, laeuft, ausfuehren } = useAktion()

  const melden = () =>
    ausfuehren(async () => {
      let id = objektId
      if (!id) {
        let ort: Ort
        try {
          ort = await ortHolen()
        } catch (e) {
          throw new LageFehler(e instanceof Error ? e.message : 'Position konnte nicht ermittelt werden.')
        }
        const o = await objektSpeichern(
          { lageId, art: 'befund', name: name.trim() || `Befund ${teamName}`.slice(0, MAX_NAME), geometrie: { typ: 'punkt', lat: ort.lat, lng: ort.lng } },
          wer,
        )
        id = o.id
        setObjektId(id)
      }
      if (foto) {
        try {
          await fotoHochladen(lageId, foto, { objektId: id })
        } catch (e) {
          throw new LageFehler(`Befund wurde gemeldet, das Foto noch nicht: ${fehlerText(e)}`)
        }
      }
      onClose()
    })

  return (
    <Modal
      open
      onClose={onClose}
      title="Befund melden"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {objektId ? 'Schließen' : 'Abbrechen'}
          </Button>
          <Button disabled={laeuft || (!!objektId && !foto)} onClick={() => void melden()}>
            {laeuft ? 'Wird gesendet …' : objektId ? 'Foto erneut senden' : 'Befund senden'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <TextInput label="Was wurde gefunden?" value={name} maxLength={MAX_NAME} disabled={!!objektId} placeholder="z. B. Wärmequelle am Waldrand" onChange={(e) => setName(e.target.value)} />
        {FOTOS_VERFUEGBAR ? (
          <>
            <FotoKnopf label={foto ? 'Anderes Foto' : 'Foto aufnehmen'} onDatei={setFoto} />
            {foto && <p className="text-sm text-ok">Foto ausgewählt.</p>}
          </>
        ) : (
          <p className="text-sm text-gray-600">Fotos sind nur mit Anmeldung (Cloud-Modus) möglich – der Befund wird ohne Foto gemeldet.</p>
        )}
        <p className="text-sm text-gray-600">Der Befund wird an Ihrem aktuellen Standort eingetragen.</p>
        <Fehler text={fehler} />
      </div>
    </Modal>
  )
}
