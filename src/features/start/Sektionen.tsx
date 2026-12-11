import { CalendarClock, CloudSun, ChevronRight, TriangleAlert, Wrench } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Ausleihe, Reservierung, Termin } from '../../db/types'
import { Card, cx, Stat } from '../../components/ui'
import { formatStunden } from '../../lib/calc'
import { windyUrl } from '../einsatz/logic/checkliste'
import { monatsTage } from '../reservierungen/logik'
import { FARBEN_LEGENDE, pillKlasse, punktKlasse } from './farben'
import {
  BEREIT_LABEL,
  punkteJeTag,
  type BereitStatus,
  type BereitZeile,
  type Hinweis,
  type KalenderEintrag,
  type Kennzahlen,
  type Stufe,
} from './logik'

const MONATE = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
const linkKlasse = 'inline-flex min-h-11 items-center text-sm font-bold text-rot-700 hover:text-rot-800'

/* ------------------------------------------------------------ Termine & Reservierungen */

function MiniKalender({ jetzt, termine, reservierungen, ausleihen }: { jetzt: Date; termine: Termin[]; reservierungen: Reservierung[]; ausleihen: Ausleihe[] }) {
  const tage = monatsTage(jetzt.getFullYear(), jetzt.getMonth(), jetzt)
  const punkte = punkteJeTag(tage, termine, reservierungen, ausleihen)
  return (
    <div className="w-72 shrink-0 border-r border-linie p-3">
      <div className="mb-1 text-center text-sm font-bold">
        {MONATE[jetzt.getMonth()]} {jetzt.getFullYear()}
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-bold text-gray-600" aria-hidden>
        {WOCHENTAGE.map((w) => (
          <div key={w}>{w}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
        {tage.map((t) => {
          const p = punkte.get(t.datum) ?? []
          return (
            <Link
              key={t.datum}
              to="/kalender"
              aria-label={`${t.tag}. ${MONATE[Number(t.datum.slice(5, 7)) - 1]}${p.length ? `, ${p.length} Eintrag/Einträge` : ''}`}
              className={cx('flex min-h-11 flex-col items-center justify-center rounded hover:bg-flaeche', !t.imMonat && 'text-gray-400')}
            >
              <span className={cx('inline-flex min-w-6 items-center justify-center rounded-full font-semibold', t.heute && 'bg-rot-700 font-bold text-white')}>{t.tag}</span>
              <span className="mt-0.5 flex h-2 justify-center gap-0.5">
                {p.map((f, i) => (
                  <span key={i} className={cx('h-1.5 w-1.5 rounded-full', punktKlasse(f))} />
                ))}
              </span>
            </Link>
          )
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-600">
        {FARBEN_LEGENDE.map((l) => (
          <span key={l.label} className="inline-flex items-center gap-1">
            <span className={cx('h-2 w-2 rounded-full', punktKlasse(l.farbe))} />
            {l.label}
          </span>
        ))}
      </div>
    </div>
  )
}

const MAX_LISTE = 8

function tagKopf(tag: string, heute: string) {
  const d = new Date(`${tag}T12:00`)
  return { wt: tag === heute ? 'HEUTE' : d.toLocaleDateString('de-AT', { weekday: 'short' }).replace('.', '').toUpperCase(), nr: d.getDate() }
}

export function TermineKarte({
  eintraege,
  heute,
  jetzt,
  termine,
  reservierungen,
  ausleihen,
  className,
}: {
  eintraege: KalenderEintrag[]
  heute: string
  jetzt: Date
  termine: Termin[]
  reservierungen: Reservierung[]
  ausleihen: Ausleihe[]
  className?: string
}) {
  const sichtbar = eintraege.slice(0, MAX_LISTE)
  return (
    <Card
      className={className}
      title="Termine & Reservierungen – nächste 14 Tage"
      actions={
        <Link to="/kalender" className={linkKlasse}>
          Kalender öffnen
        </Link>
      }
    >
      <div className="-m-4 flex">
        <div className="hidden lg:block">
          <MiniKalender jetzt={jetzt} termine={termine} reservierungen={reservierungen} ausleihen={ausleihen} />
        </div>
        {sichtbar.length === 0 ? (
          <p className="flex-1 p-4 text-sm text-gray-600">Keine Termine oder Reservierungen in den nächsten 14 Tagen.</p>
        ) : (
          <ul className="min-w-0 flex-1 divide-y divide-linie">
            {sichtbar.map((e) => {
              const k = tagKopf(e.tag, heute)
              return (
                <li key={e.key}>
                  <Link to="/kalender" className={cx('flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-flaeche', e.farbe.key === 'beantragt' && 'bg-warn-bg/40')}>
                    <div className="w-11 shrink-0 text-center leading-tight">
                      <div className={cx('text-[11px] font-bold', e.tag === heute ? 'text-rot-700' : 'text-gray-600')}>{k.wt}</div>
                      <div className="text-xl font-bold text-dunkel">{k.nr}</div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="break-words font-bold">{e.titel}</div>
                      <div className="text-sm text-gray-600">{e.zeit}</div>
                    </div>
                    <span className={cx('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold', pillKlasse(e.farbe))}>{e.badge}</span>
                  </Link>
                </li>
              )
            })}
            {eintraege.length > MAX_LISTE && (
              <li>
                <Link to="/kalender" className="flex min-h-11 items-center px-4 text-sm font-semibold text-rot-700 hover:bg-flaeche">
                  + {eintraege.length - MAX_LISTE} weitere im Kalender
                </Link>
              </li>
            )}
          </ul>
        )}
      </div>
    </Card>
  )
}

/* ------------------------------------------------------------ Kennzahlen */

export function KennzahlenKarten({ k, jahr, monat, className }: { k: Kennzahlen; jahr: number; monat: number; className?: string }) {
  return (
    <section aria-label={`Kennzahlen ${jahr}`} className={cx('grid grid-cols-3 gap-2 sm:gap-3', className)}>
      <Stat label={`Einsätze ${jahr}`} value={k.einsaetze} sub={`davon ${k.uebungen} ${k.uebungen === 1 ? 'Trainingsflug' : 'Trainingsflüge'}`} />
      <Stat label={`Flüge ${jahr}`} value={k.fluege} sub={k.fluege ? `Ø ${k.minutenJeFlug} min je Flug` : 'noch keine Flüge'} />
      <Stat label={`Flugstunden ${jahr}`} value={formatStunden(k.minuten)} sub={`im ${MONATE[monat]} ${formatStunden(k.minutenMonat)}`} />
    </section>
  )
}

/* ------------------------------------------------------------ Einsatzbereitschaft */

const AMPEL: Record<BereitStatus, { punkt: string; pill: string }> = {
  bereit: { punkt: 'bg-ok', pill: 'bg-ok-bg text-ok' },
  im_einsatz: { punkt: 'bg-blau', pill: 'bg-blau-bg text-blau' },
  verliehen: { punkt: 'bg-blau', pill: 'bg-blau-bg text-blau' },
  eingeschraenkt: { punkt: 'bg-amber-500', pill: 'bg-warn-bg text-warn' },
  nicht_bereit: { punkt: 'bg-fehler', pill: 'bg-fehler-bg text-fehler' },
}

export function Einsatzbereitschaft({ zeilen, className }: { zeilen: BereitZeile[]; className?: string }) {
  return (
    <Card
      className={className}
      title="Einsatzbereitschaft"
      actions={
        <Link to="/geraete" className={linkKlasse}>
          Geräte
        </Link>
      }
    >
      {zeilen.length === 0 ? (
        <p className="text-sm text-gray-600">Noch keine Geräte angelegt.</p>
      ) : (
        <ul className="-m-4 divide-y divide-linie">
          {zeilen.map(({ geraet, status, detail }) => (
            <li key={geraet.id}>
              <Link to={`/geraete/${geraet.id}`} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-flaeche">
                <span className={cx('h-3 w-3 shrink-0 rounded-full', AMPEL[status].punkt)} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{geraet.name}</div>
                  {detail && <div className="break-words text-sm text-gray-600">{detail}</div>}
                </div>
                <span className={cx('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold', AMPEL[status].pill)}>{BEREIT_LABEL[status]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/* ------------------------------------------------------------ Hinweise */

const RAND: Record<Stufe, string> = { rot: 'border-l-fehler', gelb: 'border-l-amber-600', info: 'border-l-blau' }
const ICON = { pilot: TriangleAlert, geraet: Wrench, kalender: CalendarClock }

export function HinweiseKarte({ liste, className }: { liste: Hinweis[]; className?: string }) {
  return (
    <Card className={className} title={`Hinweise${liste.length ? ` (${liste.length})` : ''}`}>
      <ul className="-m-4 divide-y divide-linie">
        {liste.length === 0 && <li className="px-4 py-3 text-sm text-gray-600">Keine Hinweise – alles in Ordnung.</li>}
        {liste.map((h) => {
          const Icon = ICON[h.icon]
          return (
            <li key={h.key}>
              <Link to={h.to} className={cx('flex min-h-14 items-center gap-3 border-l-4 px-4 py-2.5 hover:bg-flaeche', RAND[h.stufe])}>
                <Icon size={20} className={cx('shrink-0', h.stufe === 'rot' ? 'text-fehler' : h.stufe === 'gelb' ? 'text-warn' : 'text-blau')} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="break-words font-bold">{h.titel}</div>
                  <div className="break-words text-sm text-gray-600">{h.text}</div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-0.5 text-sm font-bold text-rot-700">
                  {h.link}
                  <ChevronRight size={16} aria-hidden />
                </span>
              </Link>
            </li>
          )
        })}
        <li>
          <a href={windyUrl()} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center gap-3 px-4 py-2.5 font-bold text-blau hover:bg-flaeche">
            <CloudSun size={20} aria-hidden /> Wetter-Schnellcheck vor dem Flug öffnen
            <ChevronRight size={16} className="ml-auto" aria-hidden />
          </a>
        </li>
      </ul>
    </Card>
  )
}
