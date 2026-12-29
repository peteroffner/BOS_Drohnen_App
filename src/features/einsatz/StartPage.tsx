import { ClipboardList, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, cx, EmptyState } from '../../components/ui'
import { useOrg } from '../../lib/useOrg'
import { useDarf } from '../auth/kontext'
import { lokalesDatum } from '../reservierungen/logik'
import { LageKachel } from '../einsatzleitung/LageKachel'
import { useAusleihen } from '../geraete/daten'
import { useKalenderDaten } from '../start/daten'
import { LaufendeEinsaetze } from '../start/LaufendeEinsaetze'
import { begruessung, bereitschaft, hinweise, kalenderEintraege, kennzahlen, langesDatum, laufendeEinsaetze } from '../start/logik'
import { Einsatzbereitschaft, HinweiseKarte, KennzahlenKarten, TermineKarte } from '../start/Sektionen'
import { EinsatzZeile } from './components/EinsatzZeile'
import { useEinsaetze, useGeraete, useMaengel, usePiloten } from './data'
import { laufenderFlug } from './logic/einsatz'

function NeuerEinsatzButton({ className }: { className?: string }) {
  return (
    <Link
      to="/einsaetze/neu"
      className={cx('flex items-center justify-center gap-3 rounded-lg bg-rot-700 font-bold text-white shadow-sm hover:bg-rot-800 active:bg-rot-900', className)}
    >
      <Plus size={28} strokeWidth={3} aria-hidden /> Neuer Einsatz
    </Link>
  )
}

export function StartPage() {
  const org = useOrg()
  const orgId = org?.id ?? ''
  const einsaetze = useEinsaetze(orgId)
  const piloten = usePiloten(orgId)
  const geraete = useGeraete(orgId)
  const maengel = useMaengel(orgId)
  const ausleihen = useAusleihen(orgId)
  const kalender = useKalenderDaten(orgId)
  const [jetzt] = useState(() => new Date())
  const darfAnlegen = useDarf('einsatz.anlegen')
  const darfEntscheiden = useDarf('reservierung.entscheiden')
  if (!org || !einsaetze || !piloten || !geraete || !maengel || !ausleihen || !kalender) return null

  const offen = laufendeEinsaetze(einsaetze)
  const fluegeLaufen = offen.filter((e) => laufenderFlug(e)).length
  const letzte = [...einsaetze]
    .filter((e) => e.status === 'abgeschlossen')
    .sort((a, b) => b.datum.localeCompare(a.datum))
    .slice(0, 5)
  const k = kennzahlen(einsaetze, jetzt)
  const eintraege = kalenderEintraege(kalender.termine, kalender.reservierungen, ausleihen, geraete, jetzt)
  const bereit = bereitschaft(geraete, einsaetze, ausleihen, maengel)
  const liste = hinweise({
    piloten,
    einsaetze,
    regeln: org.freigabeRegeln,
    geraete,
    maengel,
    ausleihen,
    reservierungen: kalender.reservierungen,
    darfEntscheiden,
    jetzt,
  })
  const bereiteGeraete = bereit.filter((b) => b.status === 'bereit')
  const zusammenfassung = [
    `${offen.length} ${offen.length === 1 ? 'Einsatz' : 'Einsätze'} offen`,
    fluegeLaufen > 0 && `${fluegeLaufen} ${fluegeLaufen === 1 ? 'Flug läuft' : 'Flüge laufen'}`,
    bereiteGeraete.length > 0 && (bereiteGeraete.length === 1 ? `${bereiteGeraete[0].geraet.name} ist bereit` : `${bereiteGeraete.length} Geräte bereit`),
  ].filter(Boolean)

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-dunkel lg:text-3xl">
            {begruessung(jetzt)}, {org.name}
          </h1>
          <p className="text-sm text-gray-600">
            {langesDatum(jetzt)} · {zusammenfassung.join(' · ')}
          </p>
        </div>
        {darfAnlegen && <NeuerEinsatzButton className="hidden min-h-16 shrink-0 px-8 text-xl lg:flex" />}
      </div>
      <LageKachel orgId={org.id} />

      <LaufendeEinsaetze einsaetze={offen} geraete={geraete} />

      {darfAnlegen && <NeuerEinsatzButton className="min-h-16 px-6 text-xl lg:hidden" />}

      {/* Handy: eine Spalte (Termine → Kennzahlen → Bereitschaft → Hinweise);
          PC: zwei unabhängige Spalten, damit keine Lücken entstehen */}
      <div className="grid gap-5 lg:grid-cols-[1.8fr_1fr] lg:items-start">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
        <TermineKarte
          className="min-w-0 lg:order-2"
          eintraege={eintraege}
          heute={lokalesDatum(jetzt)}
          jetzt={jetzt}
          termine={kalender.termine}
          reservierungen={kalender.reservierungen}
          ausleihen={ausleihen}
        />
        <KennzahlenKarten className="lg:order-1" k={k} jahr={jetzt.getFullYear()} monat={jetzt.getMonth()} />
        </div>
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
        <Einsatzbereitschaft zeilen={bereit} />
        <HinweiseKarte liste={liste} />
        </div>
      </div>

      <Card
        title="Zuletzt abgeschlossen"
        actions={
          <Link to="/einsaetze" className="inline-flex min-h-11 items-center text-sm font-bold text-rot-700">
            Alle Einsätze
          </Link>
        }
      >
        {letzte.length === 0 ? (
          <EmptyState icon={<ClipboardList size={32} />} title="Noch keine abgeschlossenen Einsätze" />
        ) : (
          <ul className="-m-4 divide-y divide-linie">
            {letzte.map((e) => (
              <EinsatzZeile key={e.id} e={e} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
