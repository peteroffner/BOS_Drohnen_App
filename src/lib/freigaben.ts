/**
 * Freigaben-Baum: Module (Seiten) mit ihren Funktionen. Der Administrator kann pro Benutzer
 * Module/Funktionen ENTZIEHEN; die Rolle (rechte.ts) bleibt die Obergrenze.
 * Gespeichert wird die Liste der entzogenen Schlüssel (mitglieder.entzogen).
 */
import { AKTION_MODUL, rolleDarf, type Aktion, type ModulKey, type Rolle } from './rechte'

export interface BaumFunktion {
  key: Aktion
  label: string
}
export interface BaumModul {
  key: ModulKey
  label: string
  beschreibung: string
  /** Pfad der Seite (für Hinweise) */
  pfad: string
  funktionen: BaumFunktion[]
}

const FUNKTIONEN: Record<Aktion, string> = {
  'einsatz.anlegen': 'Einsatz anlegen',
  'einsatz.alle_bearbeiten': 'Alle (fremde) Einsätze bearbeiten und löschen',
  'einsatz.eigene_bearbeiten': 'Eigene Einsätze bearbeiten',
  'einsatz.nachtrag': 'Nachtrag zu abgeschlossenem Einsatz',
  'einsatz.abgeschlossen_bearbeiten': 'Abgeschlossene Einsätze nachträglich bearbeiten',
  'einsatz.endgueltig_loeschen': 'Einsätze endgültig löschen',
  'lage.anlegen': 'Lage anlegen',
  'lage.fuehren': 'Lage führen (Objekte, Aufträge, beenden)',
  'lage.melden': 'Melden (Status, Position, Befunde, Tagebuch)',
  'termin.verwalten': 'Termine verwalten (Übungen, Schulungen)',
  'reservierung.beantragen': 'Geräte reservieren',
  'reservierung.entscheiden': 'Reservierungen genehmigen/ablehnen',
  'reservierung.ausgeben': 'Reservierte Geräte ausgeben',
  'pilot.verwalten': 'Piloten anlegen und bearbeiten',
  'pilot.eigene_stammdaten': 'Eigene Stammdaten bearbeiten',
  'freigabe.erteilen': 'Piloten-Freigabe erteilen',
  'geraet.verwalten': 'Geräte, Akkus und Zubehör verwalten',
  'geraet.verleihen': 'Geräte verleihen',
  'verleih.loeschen': 'Verleih-Einträge löschen',
  'wartung.durchfuehren': 'Wartung durchführen',
  'mangel.anlegen': 'Mängel melden',
  'mangel.beheben': 'Mängel beheben',
  'org.einstellungen': 'Organisation und Freigaberegeln ändern',
  'benutzer.verwalten': 'Benutzer, Rollen und Einladungen verwalten',
  'daten.wiederherstellen': 'Backup einspielen / Demodaten',
  export: 'Exportieren (PDF, Excel, CSV, Backup)',
}

const MODULE: Omit<BaumModul, 'funktionen'>[] = [
  { key: 'modul.einsaetze', label: 'Einsätze', beschreibung: 'Einsatzliste, Einsatz anlegen und durchführen', pfad: '/einsaetze' },
  { key: 'modul.einsatzleitung', label: 'Einsatzleitung', beschreibung: 'Gemeinsame Lage, Teams, Aufträge, Lagetagebuch', pfad: '/einsatzleitung' },
  { key: 'modul.flugbuch', label: 'Flugbuch', beschreibung: 'Flugbuch-Übersicht', pfad: '/flugbuch' },
  { key: 'modul.piloten', label: 'Piloten', beschreibung: 'Pilotenliste, Qualifikationen, Freigaben', pfad: '/piloten' },
  { key: 'modul.geraete', label: 'Geräte', beschreibung: 'Geräte, Wartung, Mängel, Verleih', pfad: '/geraete' },
  { key: 'modul.kalender', label: 'Kalender', beschreibung: 'Termine und Reservierungen', pfad: '/kalender' },
  { key: 'modul.karte', label: 'Karte', beschreibung: 'Kartenansicht', pfad: '/karte' },
  { key: 'modul.auswertung', label: 'Auswertung & Export', beschreibung: 'Statistik, Export, Backup', pfad: '/auswertung' },
  { key: 'modul.benutzer', label: 'Benutzer', beschreibung: 'Benutzerverwaltung', pfad: '/benutzer' },
  { key: 'modul.einstellungen', label: 'Einstellungen', beschreibung: 'Organisation und Einstellungen', pfad: '/einstellungen' },
]

/** Der Baum: Reihenfolge der Funktionen folgt der Aktionsliste in rechte.ts. */
export const FREIGABE_BAUM: BaumModul[] = MODULE.map((m) => ({
  ...m,
  funktionen: (Object.keys(FUNKTIONEN) as Aktion[]).filter((a) => AKTION_MODUL[a] === m.key).map((a) => ({ key: a, label: FUNKTIONEN[a] })),
}))

export const MODUL_SCHLUESSEL: string[] = MODULE.map((m) => m.key)
const BEKANNT = new Set<string>([...MODUL_SCHLUESSEL, ...(Object.keys(FUNKTIONEN) as string[])])

/** Zustand eines Moduls: an, aus oder teilweise (nur einzelne Funktionen entzogen). */
export type ModulZustand = 'an' | 'teilweise' | 'aus'

/** Funktionen des Moduls, die die ROLLE überhaupt erlaubt (nur diese sind schaltbar). */
export function schaltbareFunktionen(modul: BaumModul, rolle: Rolle): BaumFunktion[] {
  return modul.funktionen.filter((f) => rolleDarf(rolle, f.key))
}

export function modulZustand(modul: BaumModul, rolle: Rolle, entzogen: readonly string[]): ModulZustand {
  if (entzogen.includes(modul.key)) return 'aus'
  const fn = schaltbareFunktionen(modul, rolle)
  if (fn.length === 0) return 'an'
  const entzogeneFn = fn.filter((f) => entzogen.includes(f.key)).length
  if (entzogeneFn === 0) return 'an'
  return entzogeneFn === fn.length ? 'aus' : 'teilweise'
}

/** Ist die Funktion für den Benutzer wirksam an (Rolle erlaubt + nicht entzogen + Modul an)? */
export function funktionAn(modul: BaumModul, f: BaumFunktion, rolle: Rolle, entzogen: readonly string[]): boolean {
  return rolleDarf(rolle, f.key) && !entzogen.includes(modul.key) && !entzogen.includes(f.key)
}

/** Modul komplett ein-/ausschalten (aus: Modulschlüssel; an: Modul- und Funktionsschlüssel entfernen). */
export function modulSchalten(modul: BaumModul, entzogen: readonly string[], an: boolean): string[] {
  const ohne = entzogen.filter((k) => k !== modul.key && !modul.funktionen.some((f) => f.key === k))
  return an ? ohne : [...ohne, modul.key]
}

/** Einzelne Funktion ein-/ausschalten (nur bei eingeschaltetem Modul sinnvoll). */
export function funktionSchalten(modul: BaumModul, key: Aktion, entzogen: readonly string[], an: boolean): string[] {
  if (entzogen.includes(modul.key)) return [...entzogen]
  const ohne = entzogen.filter((k) => k !== key)
  return an ? ohne : [...ohne, key]
}

/**
 * Liste zum Speichern bereinigen: nur bekannte Schlüssel, ohne Doppelte, ohne Funktionsschlüssel
 * eines entzogenen Moduls und ohne Funktionen, die die Rolle ohnehin nicht erlaubt.
 */
export function entzogenBereinigen(entzogen: readonly string[], rolle: Rolle): string[] {
  const module = new Set(entzogen.filter((k) => MODUL_SCHLUESSEL.includes(k)))
  const aus = new Set<string>(module)
  for (const k of entzogen) {
    if (!BEKANNT.has(k) || MODUL_SCHLUESSEL.includes(k)) continue
    const a = k as Aktion
    if (module.has(AKTION_MODUL[a]) || !rolleDarf(rolle, a)) continue
    aus.add(k)
  }
  return [...aus].sort()
}

/** Zusammenfassung für die Benutzerliste, z. B. „2 Module, 1 Funktion eingeschränkt“. */
export function entzogenZusammenfassung(entzogen: readonly string[] | null | undefined): string {
  const e = (entzogen ?? []).filter((k) => BEKANNT.has(k))
  if (e.length === 0) return ''
  const m = e.filter((k) => MODUL_SCHLUESSEL.includes(k)).length
  const f = e.length - m
  const teile = []
  if (m) teile.push(`${m} ${m === 1 ? 'Modul' : 'Module'}`)
  if (f) teile.push(`${f} ${f === 1 ? 'Funktion' : 'Funktionen'}`)
  return `${teile.join(', ')} eingeschränkt`
}
