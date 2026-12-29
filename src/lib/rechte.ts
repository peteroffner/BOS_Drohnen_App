/**
 * Rollen und Rechte – gemeinsamer Vertrag für UI (Ausblenden/Sperren) und
 * Supabase-RLS (verbindliche Durchsetzung, siehe supabase/migrations).
 * Änderungen hier IMMER auch in den RLS-Policies nachziehen.
 */

export type Rolle = 'admin' | 'teamleiter' | 'pilot' | 'leser'

export const ROLLEN: { value: Rolle; label: string; beschreibung: string }[] = [
  { value: 'admin', label: 'Administrator', beschreibung: 'Alles, inkl. Benutzer, Freigaben und Einstellungen' },
  { value: 'teamleiter', label: 'Sachbearbeiter Drohne', beschreibung: 'Alle Einsätze, Piloten-Stammdaten, Geräte, Wartung' },
  { value: 'pilot', label: 'Pilot', beschreibung: 'Einsätze anlegen und eigene Einsätze durchführen, eigene Stammdaten' },
  { value: 'leser', label: 'Nur lesen', beschreibung: 'Einsicht und Auswertung (z. B. Bezirk), keine Änderungen' },
]

export type Aktion =
  | 'einsatz.anlegen'
  | 'einsatz.alle_bearbeiten' // fremde, nicht abgeschlossene Einsätze bearbeiten/löschen
  | 'einsatz.eigene_bearbeiten' // selbst angelegt oder als Pilot eingetragen
  | 'einsatz.nachtrag'
  | 'einsatz.abgeschlossen_bearbeiten' // abgeschlossenen Einsatz ändern, nur mit Kommentar (Änderungsprotokoll)
  | 'lage.anlegen' // Einsatzleitung: neue Lage
  | 'lage.fuehren' // Lage führen (zusätzlich immer der Einsatzleiter der Lage, siehe features/einsatzleitung)
  | 'lage.melden' // Teamstatus, Position, Auftragsstatus, Befunde, Fotos, Tagebuch
  | 'termin.verwalten' // Kalendertermine (Übungen, Schulungen …) anlegen/ändern/löschen
  | 'einsatz.endgueltig_loeschen' // auch abgeschlossene Einsätze löschen (Flugstunden/Akkuzyklen entfallen)
  | 'pilot.verwalten' // Piloten anlegen/bearbeiten/deaktivieren, Qualifikationen
  | 'pilot.eigene_stammdaten' // eigenen Piloten-Datensatz (ohne Freigabe/aktiv)
  | 'freigabe.erteilen'
  | 'geraet.verwalten' // Geräte, Akkus, Zubehör/Inventar
  | 'geraet.verleihen' // Verleih an andere Organisationen (Ausgabe/Rückgabe)
  | 'verleih.loeschen' // Verleih-Eintrag löschen (z. B. Fehleingabe)
  | 'reservierung.beantragen' // Gerät reservieren (Antrag stellen, eigene stornieren)
  | 'reservierung.entscheiden' // Anträge genehmigen/ablehnen, alle stornieren
  | 'reservierung.ausgeben' // aus einer genehmigten Reservierung die Ausgabe starten
  | 'wartung.durchfuehren'
  | 'mangel.anlegen'
  | 'mangel.beheben'
  | 'org.einstellungen' // Organisation, Freigaberegeln
  | 'benutzer.verwalten' // Einladungen, Rollen
  | 'daten.wiederherstellen' // Backup einspielen / Demodaten
  | 'export' // PDF/Excel/CSV/Backup herunterladen

const MATRIX: Record<Aktion, Rolle[]> = {
  'einsatz.anlegen': ['admin', 'teamleiter', 'pilot'],
  'einsatz.alle_bearbeiten': ['admin', 'teamleiter'],
  'einsatz.eigene_bearbeiten': ['admin', 'teamleiter', 'pilot'],
  'einsatz.nachtrag': ['admin', 'teamleiter', 'pilot'],
  'einsatz.endgueltig_loeschen': ['admin'],
  'einsatz.abgeschlossen_bearbeiten': ['admin'],
  'lage.anlegen': ['admin', 'teamleiter'],
  'lage.fuehren': ['admin', 'teamleiter'],
  'lage.melden': ['admin', 'teamleiter', 'pilot'],
  'termin.verwalten': ['admin', 'teamleiter'],
  'pilot.verwalten': ['admin', 'teamleiter'],
  'pilot.eigene_stammdaten': ['admin', 'teamleiter', 'pilot'],
  'freigabe.erteilen': ['admin'],
  'geraet.verwalten': ['admin', 'teamleiter'],
  'geraet.verleihen': ['admin', 'teamleiter'],
  'verleih.loeschen': ['admin'],
  'reservierung.beantragen': ['admin', 'teamleiter'],
  'reservierung.entscheiden': ['admin'],
  'reservierung.ausgeben': ['admin'],
  'wartung.durchfuehren': ['admin', 'teamleiter'],
  'mangel.anlegen': ['admin', 'teamleiter', 'pilot'],
  'mangel.beheben': ['admin', 'teamleiter'],
  'org.einstellungen': ['admin'],
  'benutzer.verwalten': ['admin'],
  'daten.wiederherstellen': ['admin'],
  export: ['admin', 'teamleiter', 'pilot', 'leser'],
}

/** Module (Seiten) – Schlüssel der Freischaltungen, siehe src/lib/freigaben.ts */
export type ModulKey =
  | 'modul.einsaetze'
  | 'modul.einsatzleitung'
  | 'modul.flugbuch'
  | 'modul.piloten'
  | 'modul.geraete'
  | 'modul.kalender'
  | 'modul.karte'
  | 'modul.auswertung'
  | 'modul.benutzer'
  | 'modul.einstellungen'

/** Jede Aktion gehört genau einem Modul (Entzug des Moduls entzieht alle seine Aktionen). */
export const AKTION_MODUL: Record<Aktion, ModulKey> = {
  'einsatz.anlegen': 'modul.einsaetze',
  'einsatz.alle_bearbeiten': 'modul.einsaetze',
  'einsatz.eigene_bearbeiten': 'modul.einsaetze',
  'einsatz.nachtrag': 'modul.einsaetze',
  'einsatz.abgeschlossen_bearbeiten': 'modul.einsaetze',
  'einsatz.endgueltig_loeschen': 'modul.einsaetze',
  'lage.anlegen': 'modul.einsatzleitung',
  'lage.fuehren': 'modul.einsatzleitung',
  'lage.melden': 'modul.einsatzleitung',
  'termin.verwalten': 'modul.kalender',
  'reservierung.beantragen': 'modul.kalender',
  'reservierung.entscheiden': 'modul.kalender',
  'reservierung.ausgeben': 'modul.kalender',
  'pilot.verwalten': 'modul.piloten',
  'pilot.eigene_stammdaten': 'modul.piloten',
  'freigabe.erteilen': 'modul.piloten',
  'geraet.verwalten': 'modul.geraete',
  'geraet.verleihen': 'modul.geraete',
  'verleih.loeschen': 'modul.geraete',
  'wartung.durchfuehren': 'modul.geraete',
  'mangel.anlegen': 'modul.geraete',
  'mangel.beheben': 'modul.geraete',
  'org.einstellungen': 'modul.einstellungen',
  'benutzer.verwalten': 'modul.benutzer',
  'daten.wiederherstellen': 'modul.auswertung',
  export: 'modul.auswertung',
}

/** Erlaubt die ROLLE die Aktion (ohne individuelle Freischaltungen)? */
export function rolleDarf(rolle: Rolle | null | undefined, aktion: Aktion): boolean {
  if (!rolle) return true
  return MATRIX[aktion].includes(rolle)
}

/**
 * Ist das Modul für den Benutzer sichtbar/nutzbar? Entzogene Module sind aus.
 * Administratoren und der lokale Modus (rolle null) sind nie eingeschränkt.
 */
export function modulErlaubt(rolle: Rolle | null | undefined, modul: ModulKey, entzogen?: readonly string[] | null): boolean {
  if (!rolle || rolle === 'admin') return true
  return !entzogen?.includes(modul)
}

/**
 * Darf der Benutzer die Aktion? Die Rolle ist die Obergrenze; `entzogen` (vom Administrator
 * pro Benutzer entzogene Modul-/Aktionsschlüssel) kann nur weiter einschränken.
 * Ohne Rolle (lokaler Modus ohne Backend) ist alles erlaubt.
 */
export function darf(rolle: Rolle | null | undefined, aktion: Aktion, entzogen?: readonly string[] | null): boolean {
  if (!rolle) return true
  if (!MATRIX[aktion].includes(rolle)) return false
  if (rolle === 'admin' || !entzogen?.length) return true
  return !entzogen.includes(aktion) && !entzogen.includes(AKTION_MODUL[aktion])
}

/**
 * Darf der Benutzer diesen (nicht abgeschlossenen) Einsatz bearbeiten?
 * eigen = selbst angelegt (createdBy) ODER als Pilot im Einsatz/in einem Flug eingetragen.
 */
export function darfEinsatzBearbeiten(rolle: Rolle | null | undefined, eigen: boolean, entzogen?: readonly string[] | null): boolean {
  if (!rolle) return true
  return darf(rolle, 'einsatz.alle_bearbeiten', entzogen) || (eigen && darf(rolle, 'einsatz.eigene_bearbeiten', entzogen))
}

export const rollenLabel = (r: Rolle) => ROLLEN.find((x) => x.value === r)?.label ?? r
