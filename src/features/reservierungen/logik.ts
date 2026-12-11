import type { Ausleihe, Reservierung, ReservierungZweck, Termin, TerminArt } from '../../db/types'

export type AnzeigeStatus = 'beantragt' | 'genehmigt' | 'ausgegeben' | 'zurueck' | 'abgelehnt' | 'storniert'

export const ZWECK_LABEL: Record<ReservierungZweck, string> = { uebung: 'Übung / Ausbildung', wartung: 'Wartung' }

export const STATUS_LABEL: Record<AnzeigeStatus, string> = {
  beantragt: 'beantragt',
  genehmigt: 'genehmigt',
  ausgegeben: 'ausgegeben',
  zurueck: 'zurück',
  abgelehnt: 'abgelehnt',
  storniert: 'storniert',
}

/** Status für die Anzeige: „ausgegeben“/„zurück“ kommen aus der verknüpften Ausleihe */
export function anzeigeStatus(r: Reservierung, ausleihen: Pick<Ausleihe, 'id' | 'status'>[]): AnzeigeStatus {
  if (r.status !== 'genehmigt') return r.status
  if (!r.ausleiheId) return 'genehmigt'
  const a = ausleihen.find((x) => x.id === r.ausleiheId)
  if (!a) return 'genehmigt' // Verleih gelöscht → wieder genehmigt
  return a.status === 'zurueck' ? 'zurueck' : 'ausgegeben'
}

/** blockiert das Gerät (für Überschneidungen) */
export const istAktiv = (s: AnzeigeStatus) => s === 'beantragt' || s === 'genehmigt' || s === 'ausgegeben'

const ms = (iso: string) => new Date(iso).getTime()
export const ueberlappt = (a: { von: string; bis: string }, b: { von: string; bis: string }) => ms(a.von) < ms(b.bis) && ms(b.von) < ms(a.bis)

/** Andere aktive Reservierungen desselben Geräts, die sich mit dem Zeitraum überschneiden */
export function ueberschneidungen(
  r: Pick<Reservierung, 'id' | 'geraetId' | 'von' | 'bis'>,
  alle: Reservierung[],
  ausleihen: Pick<Ausleihe, 'id' | 'status'>[],
): Reservierung[] {
  if (!r.von || !r.bis) return []
  return alle.filter((x) => x.id !== r.id && x.geraetId === r.geraetId && istAktiv(anzeigeStatus(x, ausleihen)) && ueberlappt(x, r))
}

export interface KalenderTag {
  /** lokales Datum YYYY-MM-DD */
  datum: string
  tag: number
  imMonat: boolean
  wochenende: boolean
  heute: boolean
}

const p2 = (n: number) => String(n).padStart(2, '0')
export const lokalesDatum = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`

/** Monatsraster ab Montag, volle Wochen (5 oder 6 Zeilen). monat: 0–11 */
export function monatsTage(jahr: number, monat: number, heute = new Date()): KalenderTag[] {
  const erster = new Date(jahr, monat, 1)
  const versatz = (erster.getDay() + 6) % 7 // Montag = 0
  const start = new Date(jahr, monat, 1 - versatz)
  const letzter = new Date(jahr, monat + 1, 0).getDate()
  const zellen = Math.ceil((versatz + letzter) / 7) * 7
  const h = lokalesDatum(heute)
  return Array.from({ length: zellen }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    return { datum: lokalesDatum(d), tag: d.getDate(), imMonat: d.getMonth() === monat, wochenende: i % 7 >= 5, heute: lokalesDatum(d) === h }
  })
}

/** Reservierungen, die den (lokalen) Kalendertag berühren */
export function amTag(datum: string, liste: Reservierung[]): Reservierung[] {
  const [j, m, t] = datum.split('-').map(Number)
  const tag = { von: new Date(j, m - 1, t).toISOString(), bis: new Date(j, m - 1, t + 1).toISOString() }
  return liste.filter((r) => ueberlappt(r, tag)).sort((a, b) => a.von.localeCompare(b.von))
}

/** Genehmigte, noch nicht ausgegebene und nicht abgelaufene Reservierung eines Geräts (die nächstgelegene) */
export function passendeReservierung(geraetId: string, liste: Reservierung[], jetzt = new Date()): Reservierung | undefined {
  return liste
    .filter((r) => r.geraetId === geraetId && r.status === 'genehmigt' && !r.ausleiheId && ms(r.bis) > jetzt.getTime())
    .sort((a, b) => a.von.localeCompare(b.von))[0]
}

/** Vorbelegung des Verleih-Dialogs aus einer Reservierung */
export function ausleiheVorlage(r: Reservierung): Partial<Ausleihe> {
  return {
    reservierungId: r.id,
    empfaenger: r.organisation,
    ansprechperson: r.ansprechperson,
    telefon: r.telefon,
    zweck: ZWECK_LABEL[r.zweck] + (r.bemerkung ? ` – ${r.bemerkung}` : ''),
    geplanteRueckgabe: r.bis,
  }
}

export interface Erinnerungen {
  offeneAntraege: Reservierung[]
  ausgabeHeute: Reservierung[]
  nichtAusgegeben: Reservierung[]
  rueckgabeUeberfaellig: Ausleihe[]
}

export function erinnerungen(liste: Reservierung[], ausleihen: Ausleihe[], jetzt = new Date()): Erinnerungen {
  const heute = lokalesDatum(jetzt)
  const offenGenehmigt = liste.filter((r) => r.status === 'genehmigt' && anzeigeStatus(r, ausleihen) === 'genehmigt' && ms(r.bis) > jetzt.getTime())
  return {
    offeneAntraege: liste.filter((r) => r.status === 'beantragt').sort((a, b) => a.von.localeCompare(b.von)),
    ausgabeHeute: offenGenehmigt.filter((r) => lokalesDatum(new Date(r.von)) === heute && ms(r.von) >= jetzt.getTime()),
    nichtAusgegeben: offenGenehmigt.filter((r) => ms(r.von) < jetzt.getTime()),
    rueckgabeUeberfaellig: ausleihen.filter((a) => a.status === 'verliehen' && a.geplanteRueckgabe && ms(a.geplanteRueckgabe) < jetzt.getTime()),
  }
}

/** Antrag prüfen, Fehlermeldung oder undefined */
export function antragFehler(r: Pick<Reservierung, 'geraetId' | 'von' | 'bis' | 'zweck' | 'organisation'>): string | undefined {
  if (!r.geraetId) return 'Gerät wählen.'
  if (!r.von || !r.bis) return 'Zeitraum (von/bis) angeben.'
  if (ms(r.bis) <= ms(r.von)) return '„Bis“ muss nach „Von“ liegen.'
  if (r.zweck === 'uebung' && !r.organisation.trim()) return 'Feuerwehr / Organisation angeben.'
  return undefined
}

/** „Mo 14.12. 08:00 – Di 15.12. 20:00“ */
export function zeitraumText(von: string, bis: string): string {
  const f = (iso: string) =>
    new Date(iso).toLocaleString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '')
  return `${f(von)} – ${f(bis)}`
}

// ---------------------------------------------------------------- Termine

export const TERMIN_ARTEN: TerminArt[] = ['uebung', 'schulung', 'besprechung', 'wartung', 'sonstiges']

export const TERMIN_ART_LABEL: Record<TerminArt, string> = {
  uebung: 'Übung',
  schulung: 'Schulung',
  besprechung: 'Besprechung',
  wartung: 'Wartung',
  sonstiges: 'Sonstiges',
}

const tagStart = (datum: string) => {
  const [j, m, t] = datum.split('-').map(Number)
  return new Date(j, m - 1, t)
}

/** Zeitraum eines ganztägigen Termins: von = 00:00 des ersten Tages, bis = 00:00 NACH dem letzten Tag (exklusiv) */
export function ganztaegigZeitraum(vonDatum: string, bisDatum: string): { von: string; bis: string } {
  if (!vonDatum || !bisDatum) return { von: '', bis: '' }
  const b = tagStart(bisDatum)
  return { von: tagStart(vonDatum).toISOString(), bis: new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1).toISOString() }
}

/** Letzter (inklusiver) Kalendertag eines ganztägigen Termins als YYYY-MM-DD */
export function letzterTag(t: Pick<Termin, 'von' | 'bis'>): string {
  if (!t.bis) return ''
  return lokalesDatum(new Date(ms(t.bis) - 1))
}

/** Termine, die den (lokalen) Kalendertag berühren, nach Beginn sortiert */
export function termineAmTag(datum: string, liste: Termin[]): Termin[] {
  const s = tagStart(datum)
  const tag = { von: s.toISOString(), bis: new Date(s.getFullYear(), s.getMonth(), s.getDate() + 1).toISOString() }
  return liste.filter((t) => ueberlappt(t, tag)).sort((a, b) => a.von.localeCompare(b.von))
}

/** Kommende bzw. laufende Termine (noch nicht beendet), die nächsten zuerst */
export function naechsteTermine(liste: Termin[], jetzt = new Date(), max = 8): Termin[] {
  return liste
    .filter((t) => ms(t.bis) > jetzt.getTime())
    .sort((a, b) => a.von.localeCompare(b.von))
    .slice(0, max)
}

/** Termin prüfen, Fehlermeldung oder undefined */
export function terminFehler(t: Pick<Termin, 'titel' | 'art' | 'von' | 'bis' | 'ganztaegig'>): string | undefined {
  if (!t.titel.trim()) return 'Titel angeben.'
  if (!t.art) return 'Art wählen.'
  if (!t.von || !t.bis) return t.ganztaegig ? 'Datum (von/bis) angeben.' : 'Zeitraum (von/bis) angeben.'
  if (t.ganztaegig) {
    if (ms(t.bis) <= ms(t.von)) return '„Bis“ darf nicht vor „Von“ liegen.'
  } else if (ms(t.bis) <= ms(t.von)) return '„Bis“ muss nach „Von“ liegen.'
  return undefined
}

/** Aktive Reservierungen der betroffenen Geräte, die sich mit dem Termin überschneiden (nur Information) */
export function terminUeberschneidungen(
  t: Pick<Termin, 'von' | 'bis' | 'geraetIds'>,
  reservierungen: Reservierung[],
  ausleihen: Pick<Ausleihe, 'id' | 'status'>[],
): Reservierung[] {
  if (!t.von || !t.bis || !t.geraetIds?.length) return []
  return reservierungen.filter((r) => t.geraetIds!.includes(r.geraetId) && istAktiv(anzeigeStatus(r, ausleihen)) && ueberlappt(r, t))
}

/** „Mo 14.12. 08:00 – 10:00“ bzw. „Mo 14.12. – Di 15.12.“ bei ganztägig */
export function terminZeitText(t: Pick<Termin, 'von' | 'bis' | 'ganztaegig'>): string {
  const tag = (iso: string) => new Date(iso).toLocaleDateString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace(',', '')
  if (t.ganztaegig) {
    const ende = new Date(ms(t.bis) - 1).toISOString()
    return lokalesDatum(new Date(t.von)) === lokalesDatum(new Date(ende)) ? `${tag(t.von)} · ganztägig` : `${tag(t.von)} – ${tag(ende)} · ganztägig`
  }
  const zeit = (iso: string) => new Date(iso).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })
  return lokalesDatum(new Date(t.von)) === lokalesDatum(new Date(t.bis)) ? `${tag(t.von)} ${zeit(t.von)} – ${zeit(t.bis)}` : zeitraumText(t.von, t.bis)
}
