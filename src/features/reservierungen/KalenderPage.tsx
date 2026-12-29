import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarPlus, CalendarRange, ChevronLeft, ChevronRight, Handshake, Pencil, RotateCcw, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { db, jetzt, neueId } from '../../db/db'
import type { Ausleihe, Geraet, Reservierung, Termin, TerminArt } from '../../db/types'
import { Badge, Button, Card, EmptyState, Modal, NurAnsichtHinweis, PageHeader, Segmented, Select, TextArea, TextInput, cx } from '../../components/ui'
import { fmtDatum, fromLocalInput, toLocalInput } from '../../lib/format'
import { useOrg } from '../../lib/useOrg'
import { useDarf, useMitgliedschaft } from '../auth/kontext'
import { AusgabeModal } from '../geraete/GeraetVerleih'
import { TerminModal } from './TerminDialog'
import {
  amTag,
  antragFehler,
  anzeigeStatus,
  ausleiheVorlage,
  monatsTage,
  naechsteTermine,
  STATUS_LABEL,
  termineAmTag,
  terminZeitText,
  TERMIN_ARTEN,
  TERMIN_ART_LABEL,
  ueberschneidungen,
  ZWECK_LABEL,
  zeitraumText,
  type AnzeigeStatus,
} from './logik'

const MONATE = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

/** Farben je Status (Kalender-Balken, Punkte, Badges, Listenrand) */
const BALKEN: Record<AnzeigeStatus, string> = {
  genehmigt: 'bg-ok text-white border border-ok',
  beantragt: 'bg-warn-bg text-warn border-[1.5px] border-dashed border-amber-600',
  ausgegeben: 'bg-blau text-white border border-blau',
  zurueck: 'bg-white text-anthrazit border border-gray-500',
  abgelehnt: 'bg-flaeche text-gray-500 border border-linie line-through',
  storniert: 'bg-flaeche text-gray-500 border border-linie line-through',
}
const RAND: Record<AnzeigeStatus, string> = {
  genehmigt: 'border-l-4 border-l-ok',
  beantragt: 'border-l-4 border-dashed border-l-amber-600 bg-warn-bg/40',
  ausgegeben: 'border-l-4 border-l-blau',
  zurueck: 'border-l-4 border-l-gray-500',
  abgelehnt: 'border-l-4 border-l-linie',
  storniert: 'border-l-4 border-l-linie',
}

/** Termine: je Art eine eigene Farbe (in Helligkeit und Form von den Reservierungs-Statusfarben unterscheidbar) */
const TERMIN_BALKEN: Record<TerminArt, string> = {
  uebung: 'bg-rot-700 text-white border border-rot-900',
  schulung: 'bg-rot-100 text-rot-900 border border-rot-500',
  besprechung: 'bg-anthrazit text-white border border-dunkel',
  wartung: 'bg-white text-anthrazit border-2 border-anthrazit',
  sonstiges: 'bg-flaeche text-rot-800 border border-rot-200',
}
const TERMIN_RAND: Record<TerminArt, string> = {
  uebung: 'border-l-4 border-l-rot-700',
  schulung: 'border-l-4 border-l-rot-500',
  besprechung: 'border-l-4 border-l-anthrazit',
  wartung: 'border-l-4 border-l-dunkel',
  sonstiges: 'border-l-4 border-l-rot-200',
}

export type KalenderDaten = { reservierungen: Reservierung[]; ausleihen: Ausleihe[]; geraete: Geraet[]; termine: Termin[] }
type Daten = KalenderDaten
type Sicht = 'alle' | 'termine' | 'reservierungen'

export function KalenderPage() {
  const org = useOrg()
  const daten = useLiveQuery(async (): Promise<Daten | undefined> => {
    if (!org) return undefined
    const [reservierungen, termine, ausleihen, geraete] = await Promise.all([
      db.reservierungen.where('orgId').equals(org.id).toArray(),
      db.termine.where('orgId').equals(org.id).toArray(),
      db.ausleihen.where('orgId').equals(org.id).toArray(),
      db.geraete.where('orgId').equals(org.id).toArray(),
    ])
    return { reservierungen, termine, ausleihen, geraete: geraete.sort((a, b) => a.name.localeCompare(b.name, 'de-AT', { numeric: true })) }
  }, [org?.id])
  const darfBeantragen = useDarf('reservierung.beantragen')
  const darfTermine = useDarf('termin.verwalten')
  const [heute] = useState(() => new Date())
  const [monat, setMonat] = useState({ j: heute.getFullYear(), m: heute.getMonth() })
  const [geraetFilter, setGeraetFilter] = useState('')
  const [ansicht, setAnsicht] = useState<'kalender' | 'liste'>('kalender')
  const [tag, setTag] = useState<string>()
  const [antrag, setAntrag] = useState<Reservierung | null>(null)
  const [termin, setTermin] = useState<Termin | null>(null)
  const [sicht, setSicht] = useState<Sicht>('alle')

  if (!org || !daten) return null
  const { ausleihen, geraete } = daten
  const liste = sicht === 'termine' ? [] : daten.reservierungen.filter((r) => !geraetFilter || r.geraetId === geraetFilter)
  // Termine ohne Geräteangabe gelten für alle Geräte
  const termine = sicht === 'reservierungen' ? [] : daten.termine.filter((t) => !geraetFilter || !t.geraetIds?.length || t.geraetIds.includes(geraetFilter))
  const gName = (id: string) => geraete.find((g) => g.id === id)?.name ?? 'Gerät'

  const neuerAntrag = (datum?: string) => {
    const basis = datum ? new Date(`${datum}T08:00`) : new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + 1, 8)
    setAntrag({
      id: '',
      orgId: org.id,
      geraetId: geraetFilter || geraete.find((g) => g.standard)?.id || geraete[0]?.id || '',
      von: basis.toISOString(),
      bis: new Date(basis.getTime() + 10 * 3600000).toISOString(),
      zweck: 'uebung',
      organisation: '',
      status: 'beantragt',
      beantragtVon: { name: '' },
      beantragtAm: '',
      geaendertAm: '',
    })
  }
  const neuerTermin = (datum?: string) => {
    const basis = datum ? new Date(`${datum}T18:00`) : new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + 1, 18)
    setTermin({
      id: '',
      orgId: org.id,
      titel: '',
      art: 'uebung',
      von: basis.toISOString(),
      bis: new Date(basis.getTime() + 2 * 3600000).toISOString(),
      erstelltVon: { name: '' },
      erstelltAm: '',
      geaendertAm: '',
    })
  }
  const blaettern = (d: number) => setMonat(({ j, m }) => ({ j: m + d < 0 ? j - 1 : m + d > 11 ? j + 1 : j, m: (m + d + 12) % 12 }))

  return (
    <>
      <PageHeader
        title="Kalender"
        subtitle="Termine und Geräte-Reservierungen – Anträge gibt der Administrator frei."
        actions={
          <>
            {darfTermine && (
              <Button variant="secondary" icon={<CalendarRange size={20} />} onClick={() => neuerTermin(tag)}>
                Neuer Termin
              </Button>
            )}
            {darfBeantragen && (
              <Button icon={<CalendarPlus size={20} />} onClick={() => neuerAntrag(tag)} disabled={geraete.length === 0}>
                Neuer Antrag
              </Button>
            )}
          </>
        }
      />
      {!darfBeantragen && <NurAnsichtHinweis className="mb-3" text="Anträge stellen Sachbearbeiter Drohne und Administratoren – nur Ansicht." />}

      {!darfTermine && <NurAnsichtHinweis className="mb-3" text="Termine legen Sachbearbeiter Drohne und Administratoren an – nur Ansicht." />}

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Segmented
          label="Anzeigen"
          value={sicht}
          onChange={setSicht}
          options={[
            { value: 'alle', label: 'Alle' },
            { value: 'termine', label: 'Termine' },
            { value: 'reservierungen', label: 'Reservierungen' },
          ]}
        />
        <Select
          className="w-56"
          label="Gerät"
          value={geraetFilter}
          onChange={(e) => setGeraetFilter(e.target.value)}
          placeholder="Alle Geräte"
          options={geraete.map((g) => ({ value: g.id, label: g.name }))}
        />
        <Legende sicht={sicht} />
        <div className="w-full md:hidden">
          <Segmented
            value={ansicht}
            onChange={setAnsicht}
            options={[
              { value: 'kalender', label: 'Kalender' },
              { value: 'liste', label: 'Liste' },
            ]}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <div className={cx('min-w-0 flex-[3_1_560px]', ansicht === 'liste' && 'hidden md:block')}>
          <Kalender
            j={monat.j}
            m={monat.m}
            heute={heute}
            liste={liste}
            termine={termine}
            ausleihen={ausleihen}
            gName={gName}
            gewaehlt={tag}
            onTag={(d) => setTag(d === tag ? undefined : d)}
            onBlaettern={blaettern}
          />
          {tag && (
            <Card
              className="mt-4"
              title={new Date(`${tag}T12:00`).toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' })}
              actions={
                <>
                  {darfTermine && (
                    <Button size="sm" variant="secondary" onClick={() => neuerTermin(tag)}>
                      Termin für diesen Tag
                    </Button>
                  )}
                  {darfBeantragen && (
                    <Button size="sm" variant="secondary" onClick={() => neuerAntrag(tag)}>
                      Antrag für diesen Tag
                    </Button>
                  )}
                </>
              }
            >
              {amTag(tag, liste).length + termineAmTag(tag, termine).length === 0 ? (
                <p className="text-sm text-gray-600">Keine Termine oder Reservierungen an diesem Tag.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {termineAmTag(tag, termine).map((t) => (
                    <TerminZeile key={t.id} t={t} gName={gName} onBearbeiten={darfTermine ? setTermin : undefined} />
                  ))}
                  {amTag(tag, liste).map((r) => (
                    <ReservierungZeile key={r.id} r={r} daten={daten} gName={gName} onBearbeiten={setAntrag} />
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
        <div className={cx('flex min-w-0 flex-[2_1_340px] flex-col gap-4', ansicht === 'kalender' && 'hidden md:flex')}>
          {sicht !== 'reservierungen' && <NaechsteTermine termine={termine} gName={gName} heute={heute} onBearbeiten={darfTermine ? setTermin : undefined} />}
          {sicht !== 'termine' && <Liste liste={liste} daten={daten} gName={gName} heute={heute} onBearbeiten={setAntrag} />}
        </div>
      </div>

      {termin && <TerminModal start={termin} daten={daten} onClose={() => setTermin(null)} />}
      {antrag && <AntragModal start={antrag} daten={daten} onClose={() => setAntrag(null)} />}
    </>
  )
}

function Legende({ sicht }: { sicht: Sicht }) {
  const eintraege: AnzeigeStatus[] = ['genehmigt', 'beantragt', 'ausgegeben', 'abgelehnt']
  return (
    <div className="flex flex-col gap-1 pb-2 text-sm md:ml-auto md:items-end" aria-label="Legende">
      {sicht !== 'termine' && (
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <li className="font-semibold text-gray-600">Reservierungen:</li>
          {eintraege.map((s) => (
            <li key={s} className="flex items-center gap-1.5">
              <span className={cx('inline-block h-3 w-5 rounded-full', BALKEN[s])} aria-hidden />
              {s === 'abgelehnt' ? 'abgelehnt / storniert' : STATUS_LABEL[s]}
            </li>
          ))}
        </ul>
      )}
      {sicht !== 'reservierungen' && (
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <li className="font-semibold text-gray-600">Termine:</li>
          {TERMIN_ARTEN.map((a) => (
            <li key={a} className="flex items-center gap-1.5">
              <span className={cx('inline-block h-3 w-3 rounded-[2px]', TERMIN_BALKEN[a])} aria-hidden />
              {TERMIN_ART_LABEL[a]}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Kalender({
  j,
  m,
  heute,
  liste,
  termine,
  ausleihen,
  gName,
  gewaehlt,
  onTag,
  onBlaettern,
}: {
  j: number
  m: number
  heute: Date
  liste: Reservierung[]
  termine: Termin[]
  ausleihen: Ausleihe[]
  gName: (id: string) => string
  gewaehlt?: string
  onTag: (d: string) => void
  onBlaettern: (d: number) => void
}) {
  const tage = monatsTage(j, m, heute)
  return (
    <section aria-label="Kalender" className="rounded-lg border border-linie bg-white">
      <div className="flex items-center justify-between border-b border-linie px-3 py-2">
        <Button variant="secondary" size="sm" aria-label="Vorheriger Monat" onClick={() => onBlaettern(-1)} icon={<ChevronLeft size={18} />} />
        <h2 className="text-lg font-bold">
          {MONATE[m]} {j}
        </h2>
        <Button variant="secondary" size="sm" aria-label="Nächster Monat" onClick={() => onBlaettern(1)} icon={<ChevronRight size={18} />} />
      </div>
      <div className="grid grid-cols-7 border-b border-linie text-center text-xs font-bold text-gray-600">
        {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((t) => (
          <div key={t} className="py-2">
            {t}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {tage.map((t) => {
          const rs = amTag(t.datum, liste)
          const ts = termineAmTag(t.datum, termine)
          const anzahl = rs.length + ts.length
          const aktiv = rs.filter((r) => !['abgelehnt', 'storniert'].includes(anzeigeStatus(r, ausleihen)))
          return (
            <button
              key={t.datum}
              type="button"
              onClick={() => onTag(t.datum)}
              aria-pressed={gewaehlt === t.datum}
              aria-label={`${t.tag}. ${ts.length ? `${ts.length} Termin(e)` : ''}${ts.length && rs.length ? ', ' : ''}${rs.length ? `${rs.length} Reservierung(en)` : ''}${anzahl ? '' : 'frei'}`}
              className={cx(
                'flex min-h-14 min-w-0 flex-col items-stretch border-b border-r border-flaeche p-1 text-left align-top md:min-h-24',
                !t.imMonat && 'bg-flaeche text-gray-400',
                t.imMonat && t.wochenende && 'bg-[#fafafa]',
                gewaehlt === t.datum && 'outline outline-2 -outline-offset-2 outline-rot-700',
              )}
            >
              <span className={cx('self-start px-1 text-sm font-semibold', t.heute && 'rounded-full bg-rot-700 text-white')}>{t.tag}</span>
              {/* Handy: Punkte */}
              <span className="mt-1 flex flex-wrap justify-center gap-0.5 md:hidden" aria-hidden>
                {ts.slice(0, 3).map((x) => (
                  <span key={x.id} className={cx('h-2.5 w-2.5 rounded-[2px]', TERMIN_BALKEN[x.art])} />
                ))}
                {aktiv.slice(0, 4 - Math.min(ts.length, 3)).map((r) => (
                  <span key={r.id} className={cx('h-2 w-2 rounded-full', BALKEN[anzeigeStatus(r, ausleihen)])} />
                ))}
              </span>
              {/* PC: Balken */}
              <span className="hidden flex-col gap-0.5 md:flex">
                {ts.slice(0, 3).map((x) => (
                  <span key={x.id} className={cx('truncate rounded-[3px] px-1.5 py-0.5 text-[11px] font-semibold leading-tight', TERMIN_BALKEN[x.art])}>
                    {x.titel}
                  </span>
                ))}
                {rs.slice(0, Math.max(0, 3 - ts.length)).map((r) => (
                  <span key={r.id} className={cx('truncate rounded-full px-1.5 py-0.5 text-[11px] leading-tight', BALKEN[anzeigeStatus(r, ausleihen)])}>
                    {gName(r.geraetId)} · {r.organisation || ZWECK_LABEL[r.zweck]}
                  </span>
                ))}
                {anzahl > 3 && <span className="text-[11px] text-gray-600">+{anzahl - 3} weitere</span>}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function TerminZeile({ t, gName, onBearbeiten }: { t: Termin; gName: (id: string) => string; onBearbeiten?: (t: Termin) => void }) {
  return (
    <li className={cx('rounded-md border border-linie bg-white p-3', TERMIN_RAND[t.art])}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold">{t.titel}</div>
          <div className="text-sm text-gray-600">
            {terminZeitText(t)}
            {t.ort ? ` · ${t.ort}` : ''}
          </div>
        </div>
        <span className={cx('rounded-[4px] px-2.5 py-0.5 text-xs font-bold', TERMIN_BALKEN[t.art])}>{TERMIN_ART_LABEL[t.art]}</span>
      </div>
      {t.beschreibung && <p className="mt-1 whitespace-pre-line text-sm">{t.beschreibung}</p>}
      {!!t.geraetIds?.length && <p className="mt-1 text-xs text-gray-600">Geräte: {t.geraetIds.map(gName).join(', ')}</p>}
      {onBearbeiten && (
        <div className="mt-2">
          <Button size="sm" variant="secondary" className="min-h-11" icon={<Pencil size={16} />} onClick={() => onBearbeiten(t)}>
            Bearbeiten
          </Button>
        </div>
      )}
    </li>
  )
}

function NaechsteTermine({ termine, gName, heute, onBearbeiten }: { termine: Termin[]; gName: (id: string) => string; heute: Date; onBearbeiten?: (t: Termin) => void }) {
  const n = naechsteTermine(termine, heute)
  return (
    <Card title={`Nächste Termine (${n.length})`}>
      {n.length === 0 ? (
        <p className="text-sm text-gray-600">Keine anstehenden Termine.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {n.map((t) => (
            <TerminZeile key={t.id} t={t} gName={gName} onBearbeiten={onBearbeiten} />
          ))}
        </ul>
      )}
    </Card>
  )
}

function Liste({ liste, daten, gName, heute, onBearbeiten }: { liste: Reservierung[]; daten: Daten; gName: (id: string) => string; heute: Date; onBearbeiten: (r: Reservierung) => void }) {
  const m = useMitgliedschaft()
  const st = (r: Reservierung) => anzeigeStatus(r, daten.ausleihen)
  const offen = liste.filter((r) => r.status === 'beantragt').sort((a, b) => a.von.localeCompare(b.von))
  const laufend = liste
    .filter((r) => ['genehmigt', 'ausgegeben'].includes(st(r)) && (st(r) === 'ausgegeben' || new Date(r.bis) >= heute))
    .sort((a, b) => a.von.localeCompare(b.von))
  const meine = m ? liste.filter((r) => r.beantragtVon.userId === m.userId) : []
  const [archiv, setArchiv] = useState(false)
  const vergangen = liste.filter((r) => !offen.includes(r) && !laufend.includes(r)).sort((a, b) => b.von.localeCompare(a.von))
  const block = (titel: string, rs: Reservierung[], leer: string) => (
    <Card title={`${titel} (${rs.length})`}>
      {rs.length === 0 ? (
        <p className="text-sm text-gray-600">{leer}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rs.map((r) => (
            <ReservierungZeile key={r.id} r={r} daten={daten} gName={gName} onBearbeiten={onBearbeiten} />
          ))}
        </ul>
      )}
    </Card>
  )
  return (
    <>
      {block('Offene Anträge', offen, 'Keine offenen Anträge.')}
      {block('Genehmigt / ausgegeben', laufend, 'Keine anstehenden Reservierungen.')}
      {meine.length > 0 && block('Meine Anträge', meine.slice().sort((a, b) => b.von.localeCompare(a.von)), '')}
      {vergangen.length > 0 && (
        <div>
          <Button variant="ghost" size="sm" onClick={() => setArchiv(!archiv)}>
            {archiv ? 'Vergangene ausblenden' : `Vergangene, abgelehnte und stornierte anzeigen (${vergangen.length})`}
          </Button>
          {archiv && <div className="mt-2">{block('Vergangen / abgelehnt / storniert', vergangen, '')}</div>}
        </div>
      )}
    </>
  )
}

function ReservierungZeile({ r, daten, gName, onBearbeiten }: { r: Reservierung; daten: Daten; gName: (id: string) => string; onBearbeiten: (r: Reservierung) => void }) {
  const m = useMitgliedschaft()
  const darfEntscheiden = useDarf('reservierung.entscheiden')
  const darfAusgeben = useDarf('reservierung.ausgeben')
  const darfBeantragen = useDarf('reservierung.beantragen')
  const [ausgabe, setAusgabe] = useState(false)
  const [grundFuer, setGrundFuer] = useState<'abgelehnt' | 'storniert' | null>(null)
  const [loeschen, setLoeschen] = useState(false)
  /** versehentlich storniert: zurück auf den Status davor (ohne Angabe: als Antrag) */
  const wiederherstellen = async () => {
    await db.reservierungen.update(r.id, { status: r.statusVorStorno ?? 'beantragt', statusVorStorno: undefined, grund: undefined, geaendertAm: jetzt() })
  }
  const s = anzeigeStatus(r, daten.ausleihen)
  // lokaler Modus (keine Mitgliedschaft) = alles erlaubt
  const eigen = !m || r.beantragtVon.userId === m.userId
  /** eigener, noch nicht entschiedener Antrag: darf der Antragsteller selbst löschen (Server erlaubt das ebenfalls) */
  const eigenerAntrag = darfBeantragen && eigen && r.status === 'beantragt' && s === 'beantragt'
  const darfStornieren = (darfEntscheiden || (darfBeantragen && eigen)) && (s === 'beantragt' || s === 'genehmigt')
  const konflikte = s === 'beantragt' || s === 'genehmigt' ? ueberschneidungen(r, daten.reservierungen, daten.ausleihen) : []
  const geraet = daten.geraete.find((g) => g.id === r.geraetId)
  const [jetztMs] = useState(() => Date.now())
  const begonnen = new Date(r.von).getTime() <= jetztMs

  const entscheiden = async (status: Reservierung['status'], grund?: string) => {
    await db.reservierungen.update(r.id, {
      status,
      grund: grund?.trim() || undefined,
      ...(status === 'storniert' && (r.status === 'beantragt' || r.status === 'genehmigt') ? { statusVorStorno: r.status } : {}),
      entschiedenVon: status === 'storniert' && !darfEntscheiden ? r.entschiedenVon : (m?.anzeigename ?? m?.email ?? 'Administrator'),
      entschiedenAm: status === 'storniert' && !darfEntscheiden ? r.entschiedenAm : jetzt(),
      geaendertAm: jetzt(),
    })
  }

  return (
    <li className={cx('rounded-md border border-linie bg-white p-3', RAND[s])}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold">
            {gName(r.geraetId)} → {r.organisation || ZWECK_LABEL[r.zweck]}
          </div>
          <div className="text-sm text-gray-600">
            {zeitraumText(r.von, r.bis)} · {ZWECK_LABEL[r.zweck]}
          </div>
        </div>
        <span className={cx('rounded-full px-2.5 py-0.5 text-xs font-bold', BALKEN[s], (s === 'abgelehnt' || s === 'storniert') && 'no-underline')}>{STATUS_LABEL[s]}</span>
      </div>
      <div className="mt-1 text-xs text-gray-600">
        {r.beantragtVon.name ? `Beantragt von ${r.beantragtVon.name}` : 'Beantragt'} am {fmtDatum(r.beantragtAm)}
        {r.ansprechperson ? ` · Ansprechperson ${r.ansprechperson}${r.telefon ? `, ${r.telefon}` : ''}` : ''}
        {r.entschiedenAm && (r.status === 'genehmigt' || r.status === 'abgelehnt') ? ` · ${r.status} am ${fmtDatum(r.entschiedenAm)}` : ''}
      </div>
      {r.bemerkung && <p className="mt-1 text-sm">{r.bemerkung}</p>}
      {r.grund && <p className="mt-1 text-sm font-semibold">Grund: {r.grund}</p>}
      {konflikte.length > 0 && (
        <p className="mt-1 text-sm font-bold text-fehler">
          Überschneidung mit {konflikte.map((k) => `${k.organisation || ZWECK_LABEL[k.zweck]} (${STATUS_LABEL[anzeigeStatus(k, daten.ausleihen)]})`).join(', ')}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {s === 'beantragt' && darfEntscheiden && (
          <>
            <Button size="sm" variant="ok" onClick={() => void entscheiden('genehmigt')}>
              Genehmigen
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setGrundFuer('abgelehnt')}>
              Ablehnen
            </Button>
          </>
        )}
        {s === 'beantragt' && (darfEntscheiden || (darfBeantragen && eigen)) && (
          <Button size="sm" variant="secondary" icon={<Pencil size={16} />} onClick={() => onBearbeiten(r)}>
            Bearbeiten
          </Button>
        )}
        {s === 'genehmigt' && darfAusgeben && geraet && (
          <Button size="sm" variant="blau" className={cx(begonnen && 'ring-4 ring-blau/30')} icon={<Handshake size={16} />} onClick={() => setAusgabe(true)}>
            Ausgabe starten
          </Button>
        )}
        {s === 'ausgegeben' && (
          <Link to={`/geraete/${r.geraetId}?tab=verleih`} className="inline-flex min-h-9 items-center px-2 text-sm font-semibold text-rot-700">
            Zum Verleih / Rückgabe
          </Link>
        )}
        {s === 'storniert' && darfEntscheiden && (
          <Button size="sm" variant="secondary" icon={<RotateCcw size={16} />} onClick={() => void wiederherstellen()}>
            Wiederherstellen als {r.statusVorStorno === 'genehmigt' ? 'genehmigt' : 'Antrag'}
          </Button>
        )}
        {(((s === 'storniert' || s === 'abgelehnt') && darfEntscheiden) || eigenerAntrag) && (
          <Button size="sm" variant="ghost" icon={<Trash2 size={16} />} onClick={() => setLoeschen(true)}>
            {eigenerAntrag && !darfEntscheiden ? 'Antrag löschen' : 'Löschen'}
          </Button>
        )}
        {darfStornieren && (
          <Button size="sm" variant="ghost" icon={<X size={16} />} onClick={() => setGrundFuer('storniert')}>
            Stornieren
          </Button>
        )}
      </div>
      {ausgabe && geraet && <AusgabeModal geraet={geraet} vorlage={ausleiheVorlage(r)} onClose={() => setAusgabe(false)} />}
      {loeschen && (
        <Modal
          open
          onClose={() => setLoeschen(false)}
          title="Reservierung löschen?"
          footer={
            <>
              <Button variant="secondary" onClick={() => setLoeschen(false)}>
                Abbrechen
              </Button>
              <Button
                variant="danger"
                icon={<Trash2 size={16} />}
                onClick={async () => {
                  await db.reservierungen.delete(r.id)
                  setLoeschen(false)
                }}
              >
                Endgültig löschen
              </Button>
            </>
          }
        >
          <p className="text-anthrazit">
            Die {STATUS_LABEL[s]}e Reservierung <b>{gName(r.geraetId)} → {r.organisation || ZWECK_LABEL[r.zweck]}</b> ({zeitraumText(r.von, r.bis)}) wird für alle Benutzer gelöscht. Das kann nicht rückgängig gemacht werden.
          </p>
          {s === 'storniert' && <p className="mt-2 text-sm text-gray-600">Versehentlich storniert? Dann besser „Wiederherstellen“ wählen.</p>}
        </Modal>
      )}
      {grundFuer && (
        <GrundModal
          titel={grundFuer === 'abgelehnt' ? 'Antrag ablehnen' : 'Reservierung stornieren'}
          pflicht={grundFuer === 'abgelehnt'}
          onClose={() => setGrundFuer(null)}
          onOk={async (g) => {
            await entscheiden(grundFuer, g)
            setGrundFuer(null)
          }}
        />
      )}
    </li>
  )
}

function GrundModal({ titel, pflicht, onClose, onOk }: { titel: string; pflicht: boolean; onClose: () => void; onOk: (g: string) => void }) {
  const [g, setG] = useState('')
  return (
    <Modal
      open
      onClose={onClose}
      title={titel}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button disabled={pflicht && !g.trim()} onClick={() => onOk(g)}>
            {titel.split(' ').pop()}
          </Button>
        </>
      }
    >
      <TextArea label={pflicht ? 'Grund *' : 'Grund (optional)'} value={g} onChange={(e) => setG(e.target.value)} placeholder="z. B. Gerät im Service, eigener Einsatz geplant" />
    </Modal>
  )
}

function AntragModal({ start, daten, onClose }: { start: Reservierung; daten: Daten; onClose: () => void }) {
  const m = useMitgliedschaft()
  const neu = !start.id
  const [r, setR] = useState<Reservierung>(start)
  const [fehler, setFehler] = useState('')
  const set = (p: Partial<Reservierung>) => setR({ ...r, ...p })
  const konflikte = ueberschneidungen(r, daten.reservierungen, daten.ausleihen)
  const verliehen = daten.ausleihen.find((a) => a.geraetId === r.geraetId && a.status === 'verliehen')

  const speichern = async () => {
    const f = antragFehler(r)
    if (f) return setFehler(f)
    const sauber: Reservierung = {
      ...r,
      id: r.id || neueId(),
      organisation: r.organisation.trim(),
      ansprechperson: r.ansprechperson?.trim() || undefined,
      telefon: r.telefon?.trim() || undefined,
      bemerkung: r.bemerkung?.trim() || undefined,
      status: 'beantragt',
      beantragtVon: neu ? { userId: m?.userId, name: m?.anzeigename ?? m?.email ?? '' } : r.beantragtVon,
      beantragtAm: neu ? jetzt() : r.beantragtAm,
      geaendertAm: jetzt(),
    }
    await db.reservierungen.put(sauber)
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={neu ? 'Reservierung beantragen' : 'Antrag bearbeiten'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button onClick={() => void speichern()}>{neu ? 'Antrag senden' : 'Speichern'}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {daten.geraete.length === 0 ? (
          <EmptyState title="Noch keine Geräte angelegt" />
        ) : (
          <Select label="Gerät *" value={r.geraetId} onChange={(e) => set({ geraetId: e.target.value })} options={daten.geraete.filter((g) => g.status !== 'ausser_dienst').map((g) => ({ value: g.id, label: `${g.name} – ${[g.hersteller, g.modell].filter(Boolean).join(' ')}` }))} />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Von *" type="datetime-local" value={toLocalInput(r.von)} onChange={(e) => set({ von: fromLocalInput(e.target.value) ?? '' })} />
          <TextInput label="Bis *" type="datetime-local" value={toLocalInput(r.bis)} onChange={(e) => set({ bis: fromLocalInput(e.target.value) ?? '' })} />
        </div>
        {(konflikte.length > 0 || verliehen) && (
          <div role="alert" className="rounded-md border border-rot-200 bg-fehler-bg p-3 text-sm font-semibold text-fehler">
            {konflikte.map((k) => (
              <p key={k.id}>
                Überschneidung: {k.organisation || ZWECK_LABEL[k.zweck]}, {zeitraumText(k.von, k.bis)} ({STATUS_LABEL[anzeigeStatus(k, daten.ausleihen)]}).
              </p>
            ))}
            {verliehen && <p>Das Gerät ist derzeit an {verliehen.empfaenger} verliehen.</p>}
            <p className="mt-1 font-normal">Der Antrag kann trotzdem gestellt werden – der Administrator entscheidet.</p>
          </div>
        )}
        <Segmented
          label="Zweck *"
          value={r.zweck}
          onChange={(zweck) => set({ zweck })}
          options={[
            { value: 'uebung', label: ZWECK_LABEL.uebung },
            { value: 'wartung', label: ZWECK_LABEL.wartung },
          ]}
        />
        <TextInput
          label={r.zweck === 'uebung' ? 'Feuerwehr / Organisation *' : 'Feuerwehr / Servicepartner (optional)'}
          value={r.organisation}
          onChange={(e) => set({ organisation: e.target.value })}
          placeholder="z. B. FF Nachbarort"
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Ansprechperson" value={r.ansprechperson ?? ''} onChange={(e) => set({ ansprechperson: e.target.value })} />
          <TextInput label="Telefon" type="tel" value={r.telefon ?? ''} onChange={(e) => set({ telefon: e.target.value })} />
        </div>
        <TextArea label="Bemerkung" value={r.bemerkung ?? ''} onChange={(e) => set({ bemerkung: e.target.value })} />
        <p className="text-xs text-gray-600">
          Nach dem Senden erscheint der Antrag gelb gestrichelt im Kalender, nach der Genehmigung grün. Die Ausgabe des Geräts wird später extra gestartet – mit den Daten aus diesem Antrag.
        </p>
        {fehler && (
          <p role="alert" className="text-sm font-semibold text-fehler">
            {fehler}
          </p>
        )}
        {!neu && <Badge color="gelb">Änderungen sind nur möglich, solange der Antrag offen ist.</Badge>}
      </div>
    </Modal>
  )
}
