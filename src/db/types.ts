/**
 * Zentrales Datenmodell der App. Alle Feature-Module arbeiten mit diesen Typen.
 * IDs sind UUID-Strings (crypto.randomUUID), Zeitpunkte ISO-8601-Strings.
 * Abgeleitete Werte (Flugstunden, Akkuzyklen, Gerätestunden) werden NICHT gespeichert,
 * sondern über src/lib/stats.ts berechnet.
 */

export type ID = string
export type ISODate = string // ISO-8601 (Datum oder Datum+Zeit)

// ---------------------------------------------------------------- Organisation

export type OrgTyp = 'FF' | 'BF' | 'BtF' | 'Rettung' | 'Polizei' | 'Bergrettung' | 'Wasserrettung' | 'Sonstige'

export interface FreigabeRegeln {
  /** Qualifikationstypen, die gültig vorliegen müssen */
  pflichtQualifikationen: QualifikationTyp[]
  /** Mindestanzahl Flüge im Betrachtungszeitraum */
  mindestFluege: number
  /** Betrachtungszeitraum in Tagen */
  zeitraumTage: number
  /** Ab wie vielen Tagen vor Ablauf gelb gewarnt wird */
  warnungTageVorAblauf: number
}

export interface Organisation {
  id: ID
  name: string // z. B. "FF Musterdorf"
  typ: OrgTyp
  bezirk?: string
  bundesland?: string
  kontakt?: string
  freigabeRegeln: FreigabeRegeln
  erstelltAm: ISODate
}

// ---------------------------------------------------------------- Piloten

export type QualifikationTyp =
  | 'A1_A3' // EU-Kompetenznachweis A1/A3
  | 'A2' // EU-Fernpilotenzeugnis A2
  | 'STS' // STS-01 / STS-02
  | 'BOS_GRUND' // BOS Drohnenausbildung Grundmodul
  | 'BOS_EINSATZ' // BOS Drohnenausbildung Einsatzpilot
  | 'BOS_WAERMEBILD' // Wärmebild / Thermografie
  | 'FUNK' // Funk / Tetra
  | 'SONSTIGE'

export interface Qualifikation {
  id: ID
  typ: QualifikationTyp
  bezeichnung?: string // Freitext, v. a. bei SONSTIGE
  nummer?: string // Zertifikats-/Registrierungsnummer
  erworbenAm?: ISODate
  gueltigBis?: ISODate // leer = unbefristet
  nachweis?: Anhang
}

export interface Freigabe {
  erteilt: boolean
  erteiltVon?: string
  erteiltAm?: ISODate
  gueltigBis?: ISODate
  /** IDs der Geräte, für die die Freigabe gilt (leer = alle) */
  geraete?: ID[]
  bemerkung?: string
}

export interface Pilot {
  id: ID
  orgId: ID
  vorname: string
  nachname: string
  dienstgrad?: string
  feuerwehr?: string // falls abweichend von Organisation (z. B. Nachbarwehr)
  telefon?: string
  email?: string
  /** Flugstunden vor Einführung der App (in Minuten), werden zu den App-Stunden addiert */
  vorerfassteMinuten?: number
  vorerfassteFluege?: number
  qualifikationen: Qualifikation[]
  freigabe: Freigabe
  aktiv: boolean
  erstelltAm: ISODate
}

export interface Anhang {
  name: string
  mime: string
  dataUrl: string
}

// ---------------------------------------------------------------- Geräte & Wartung

export type GeraetStatus = 'einsatzbereit' | 'wartung' | 'ausser_dienst'

export interface Akku {
  id: ID
  nummer: string // "1", "2", "FB-1" …
  inventarnummer?: string
  seriennummer?: string
  /** Liegt in diesem Koffer (ID eines Zubehörs der Kategorie 'koffer') */
  behaelterId?: ID
  art: 'drohne' | 'fernbedienung'
  /** Zyklen vor Einführung der App */
  vorerfassteZyklen?: number
  status: 'ok' | 'beobachten' | 'ausgemustert'
  bemerkung?: string
}

export interface Geraet {
  id: ID
  orgId: ID
  name: string // "Hornisse 1"
  hersteller: string // "DJI"
  modell: string // "Matrice 300"
  payload?: string // "Zenmuse H20T"
  registrierungsnummer?: string // Betreiber-/Geräteregistrierung
  /** Inventarnummer der Drohne selbst */
  inventarnummer?: string
  seriennummer?: string
  klasse?: string // C0…C6 / Bestandsgerät
  verantwortlicher?: string
  status: GeraetStatus
  /** Standardgerät: wird bei neuen Einsätzen automatisch ausgewählt */
  standard?: boolean
  akkus: Akku[]
  /** Zubehör mit Inventarnummern (Fernsteuerung, Bildschirm, Ladegerät, Koffer …) */
  zubehoer?: Zubehoer[]
  vorerfassteMinuten?: number
  naechstesHerstellerservice?: ISODate
  erstelltAm: ISODate
}

export type ZubehoerKategorie =
  | 'fernsteuerung'
  | 'bildschirm'
  | 'ladegeraet'
  | 'koffer'
  | 'kamera'
  | 'propeller'
  | 'speicherkarte'
  | 'sonstiges'

export interface Zubehoer {
  id: ID
  kategorie: ZubehoerKategorie
  bezeichnung: string // z. B. "DJI Smart Controller", "Transportkoffer groß"
  inventarnummer?: string
  seriennummer?: string
  anzahl?: number // z. B. 4 Ersatzpropeller (Standard 1)
  /** Liegt in diesem Koffer (ID eines Zubehörs der Kategorie 'koffer'); Koffer selbst liegen in keinem Koffer */
  behaelterId?: ID
  status: 'ok' | 'defekt' | 'ausgemustert'
  bemerkung?: string
}

// ---------------------------------------------------------------- Verleih

/** Ein Inventarteil in der Übergabe-/Rückgabe-Checkliste (Kopie zum Zeitpunkt der Ausgabe) */
export interface VerleihPosition {
  /** Gerät-ID (Drohne), Akku-ID oder Zubehör-ID */
  teilId: ID
  art: 'drohne' | 'akku' | 'zubehoer'
  bezeichnung: string
  inventarnummer?: string
  seriennummer?: string
  anzahl?: number
  /** Teil liegt im Koffer mit dieser teilId (wird mit dem Koffer abgehakt) */
  behaelterId?: ID
  /** Ausgabe: mitgegeben (abgehakt) */
  ausgegeben: boolean
  /** Rückgabe: zurück und in Ordnung / beschädigt / fehlt (nur bei ausgegebenen Teilen) */
  rueckgabe?: 'ok' | 'beschaedigt' | 'fehlt'
  bemerkung?: string
}

export type ReservierungZweck = 'uebung' | 'wartung'
export type ReservierungStatus = 'beantragt' | 'genehmigt' | 'abgelehnt' | 'storniert'

/**
 * Reservierung eines Geräts (Antrag → Genehmigung). Die Ausgabe ist ein eigener Schritt:
 * „Ausgabe starten“ legt eine Ausleihe mit `reservierungId` an und setzt hier `ausleiheId`.
 * „ausgegeben“/„zurück“ werden aus der verknüpften Ausleihe abgeleitet.
 */
export interface Reservierung {
  id: ID
  orgId: ID
  geraetId: ID
  von: ISODate
  bis: ISODate
  zweck: ReservierungZweck
  /** Feuerwehr / Organisation, die das Gerät bekommt (bei Wartung optional, z. B. Servicepartner) */
  organisation: string
  ansprechperson?: string
  telefon?: string
  bemerkung?: string
  status: ReservierungStatus
  beantragtVon: { userId?: string; name: string }
  beantragtAm: ISODate
  entschiedenVon?: string
  entschiedenAm?: ISODate
  /** Grund bei Ablehnung bzw. Stornierung */
  grund?: string
  /** Status vor dem Stornieren (für „Wiederherstellen“ durch den Administrator) */
  statusVorStorno?: 'beantragt' | 'genehmigt'
  /** gesetzt, sobald die Ausgabe gestartet wurde */
  ausleiheId?: ID
  geaendertAm: ISODate
}

export interface Ausleihe {
  id: ID
  orgId: ID
  geraetId: ID
  /** Ausgabe aus einer genehmigten Reservierung */
  reservierungId?: ID
  status: 'verliehen' | 'zurueck'
  /** Feuerwehr / Organisation, die das Gerät hat */
  empfaenger: string
  ansprechperson?: string
  telefon?: string
  email?: string
  zweck?: string
  ausgabeZeit: ISODate
  ausgabeDurch: string
  ausgabeBemerkung?: string
  geplanteRueckgabe?: ISODate
  positionen: VerleihPosition[]
  rueckgabeZeit?: ISODate
  rueckgabeDurch?: string
  rueckgabeUebergebenVon?: string
  rueckgabeBemerkung?: string
  erstelltAm: ISODate
}

/** Monatliche Prüfung nach Wartungsbuch v2 */
export interface WartungsPruefung {
  id: ID
  orgId: ID
  geraetId: ID
  datum: ISODate
  jahr: number
  monat: number // 1–12
  pruefer: string
  /** itemId (aus WARTUNG_V2) -> Ergebnis */
  ergebnisse: Record<string, 'ok' | 'mangel' | 'na'>
  bemerkung?: string
}

export interface Mangel {
  id: ID
  orgId: ID
  geraetId: ID
  erstelltAm: ISODate
  quelle: 'nachkontrolle' | 'wartung' | 'manuell' | 'verleih'
  einsatzId?: ID
  ausleiheId?: ID
  beschreibung: string
  behobenAm?: ISODate
  behobenVon?: string
  massnahme?: string
}

// ---------------------------------------------------------------- Einsatz / Flüge

export type EinsatzArt = 'einsatz' | 'training' | 'checkflug'
export type Flugart = 'VLOS' | 'EVLOS' | 'BVLOS'
/** bos_flug: Flug als Behörden-/BOS-Einsatz (Abstände wie Checkliste v9) */
export type Rechtsgrundlage = 'bescheid' | 'open' | 'specific_bos' | 'bos_flug'
export type OpenUnterkategorie = 'A1' | 'A2' | 'A3'
export type EinsatzStatus = 'vorbereitung' | 'laufend' | 'nachbereitung' | 'abgeschlossen'

export interface Rolle {
  /** Verweis auf Pilot (optional), sonst Freitext */
  pilotId?: ID
  name: string
}

export interface EinsatzAenderung {
  id: ID
  zeit: ISODate
  autor: string
  userId?: string
  /** Was wurde geändert und warum (Pflicht) */
  kommentar: string
}

export type TerminArt = 'uebung' | 'schulung' | 'besprechung' | 'wartung' | 'sonstiges'

/** Allgemeiner Kalendereintrag (Übungen, Schulungen …) – angelegt von Admin/Sachbearbeiter Drohne */
export interface Termin {
  id: ID
  orgId: ID
  titel: string
  art: TerminArt
  von: ISODate
  bis: ISODate
  ganztaegig?: boolean
  ort?: string
  beschreibung?: string
  /** optional betroffene Geräte */
  geraetIds?: ID[]
  erstelltVon: { userId?: string; name: string }
  erstelltAm: ISODate
  geaendertAm: ISODate
}

export interface Unterschrift {
  rolle: 'pilot' | 'gruppenkommandant'
  pilotId?: ID
  name: string
  dataUrl: string
  zeit: ISODate
}

export interface Ereignis {
  id: ID
  zeit: ISODate
  text: string
  typ: 'info' | 'notfall' | 'meldung'
  /** Bezug zur lfd. Nr. der Checkliste (z. B. "17") oder Notfall-Nr. */
  bezug?: string
}

export interface Flug {
  id: ID
  nr: number
  pilotId: ID
  geraetId: ID
  akkuId?: ID
  /** @deprecated wird nicht mehr erfasst (12/2026) – nur Anzeige alter Flüge */
  spannungVor?: number
  /** @deprecated wird nicht mehr erfasst (12/2026) – nur Anzeige alter Flüge */
  spannungNach?: number
  start: ISODate
  landung?: ISODate // leer = Flug läuft
  zwischencheck: boolean
  bemerkung?: string
  /** Startpunkt dieses Flugs (bei größeren Einsätzen je Flug verschieden), z. B. „Einsatzabschnitt 1“ */
  startpunkt?: { position?: Position; bezeichnung?: string }
  /**
   * Pilotenwechsel während des Flugs: ab `zeit` fliegt `pilotId`.
   * `pilotId` oben = Pilot beim Start. Flugzeit wird je Pilot anteilig gezählt.
   */
  pilotWechsel?: { zeit: ISODate; pilotId: ID }[]
  /** nachträglich erfasst (vergessener Flug), nicht live gestartet/gelandet */
  nachgetragen?: boolean
  nachgetragenAm?: ISODate
}

export interface Position {
  lat: number
  lng: number
  genauigkeit?: number
}

export interface Einsatz {
  id: ID
  orgId: ID
  /** Supabase-User-ID des Anlegers (nur Cloud-Modus) – für „eigene Einsätze“ */
  erstelltVon?: string
  status: EinsatzStatus
  art: EinsatzArt
  datum: ISODate // Beginn (Datum+Uhrzeit)
  alarmierungVon?: string
  grund?: string
  /** Kurzbeschreibung für das Flugbuch */
  beschreibung?: string
  fluggebiet?: string
  gemeinde?: string
  position?: Position
  geraetIds: ID[]
  rechtsgrundlage?: Rechtsgrundlage
  openUnterkategorie?: OpenUnterkategorie
  bescheidNr?: string
  flugart: Flugart
  geplanteFlughoeheM?: number
  payload?: string
  rollen: {
    gesamtEinsatzleiter?: Rolle
    teamleiter?: Rolle
    abschnittsleiter?: Rolle
    /** verantwortlicher (erster) Pilot */
    pilot?: Rolle
    /** weitere Piloten, die in diesem Einsatz fliegen (können jederzeit ergänzt werden) */
    weiterePiloten?: Rolle[]
    /** Luftraumbeobachter / Helfer (= Hilfskräfte, Checkliste Punkt 13) */
    luftraumbeobachter?: Rolle[]
  }
  /** Version der verwendeten Checklisten-Vorlage, z. B. "bfv-checkliste-v9" */
  vorlageId: string
  /** itemId -> Antwort (siehe ChecklistItem.typ) */
  antworten: Record<string, ChecklistAntwort>
  /** Pflichtpunkte, die mit Begründung übersteuert wurden */
  uebersteuerungen?: { itemId: string; begruendung: string; zeit: ISODate }[]
  dronespaceGeprueft?: ISODate
  ereignisse: Ereignis[]
  fluege: Flug[]
  einsatzende: {
    /** Abmeldung beim Einsatzleiter / bei der Einsatzleitung */
    einsatzleiter?: ISODate
    /** optional: Abmeldung bei Luftfahrzeugen / Bereichseinsatzleitung Flugdienst */
    flugdienstAktiv?: boolean
    flugdienst?: ISODate
    /** Eingerückt / einsatzbereit an BAZ (Bezirksalarmzentrale) gemeldet */
    baz?: ISODate
    /** @deprecated alte Struktur (bis 11/2026) – nur noch Anzeige */
    leitstelle?: ISODate
    /** @deprecated alte Struktur – nur noch Anzeige */
    tower?: ISODate
    /** @deprecated alte Struktur – nur noch Anzeige */
    andereLfz?: ISODate
  }
  unfall: boolean
  unfallMeldungDatum?: ISODate
  unfallMeldungAn?: string
  anmerkungen?: string
  /** @deprecated alte Einzel-Unterschrift (bis 11/2026) – nur noch Anzeige; neu: `unterschriften` */
  unterschrift?: { name: string; dataUrl: string; zeit: ISODate }
  /** Unterschriften beim Abschluss: jeder Pilot des Einsatzes + Gruppenkommandant */
  unterschriften?: Unterschrift[]
  /** Bestätigung beim Abschluss */
  abschlussBestaetigung?: { geraetEinsatzbereit: boolean; geraetInStationierung: boolean }
  abgeschlossenAm?: ISODate
  /** Nachträge nach Abschluss (unveränderliches Protokoll) */
  nachtraege?: { zeit: ISODate; autor: string; text: string }[]
  /** Bearbeitungen eines abgeschlossenen Einsatzes durch den Administrator (append-only, mit Pflicht-Kommentar) */
  aenderungen?: EinsatzAenderung[]
  erstelltAm: ISODate
  geaendertAm: ISODate
  /** Lage (Einsatzleitung), der dieser Einsatz als Drohnenteam zugeordnet ist */
  lageId?: ID
  /** Anzeigename des Teams in der Lage, z. B. „Hornisse 1“ */
  teamName?: string
}

// ---------------------------------------------------------------- Einsatzleitung

export interface GeoPunkt {
  lat: number
  lng: number
}

export type LageStatus = 'aktiv' | 'beendet'

export interface Einsatzleiter {
  /** Supabase-User-ID – nur mit Konto kann die Person die Lage führen */
  userId?: string
  /** verknüpfter Pilot aus der Verwaltung */
  pilotId?: ID
  /** „Dienstgrad Vorname Nachname“ bzw. Freitext */
  name: string
  /** externe Person (nicht aus der eigenen Organisation) */
  extern?: boolean
}

export interface Lage {
  id: ID
  orgId: ID
  name: string
  ort?: string
  status: LageStatus
  beginn: ISODate
  ende?: ISODate
  einsatzleiter: Einsatzleiter
  mittelpunkt?: GeoPunkt
  notiz?: string
  details?: LageDetails
}

/** Einsatzdetails der Lage (Grenzen: MAX_* in features/einsatzleitung/logik.ts und Server-Trigger) */
export interface LageDetails {
  einsatzart?: string
  alarmZeit?: ISODate
  alarmQuelle?: string
  leitungFeuerwehr?: string
  kontakt?: string
  beschreibung?: string
  /** Klartext mit einfacher Formatierung (features/einsatzleitung/bemerkung.ts), nie HTML */
  bemerkungen?: string
}

export type TeamStatus = 'bereit' | 'fliegt' | 'landet' | 'akku' | 'pause' | 'abgemeldet'

/**
 * Gemeldeter Status eines Teams in einer Lage. Eigene Teams (= Einsatz): id = `<lageId>_<einsatzId>`.
 * Externe Drohnenteams ohne App: `extern`, kein `einsatzId`, id = `<lageId>_ext_<uuid>`.
 */
export interface LageTeamStatus {
  id: ID
  orgId: ID
  lageId: ID
  einsatzId?: ID
  teamName?: string
  extern?: boolean
  /** nur externe Teams, jeweils Freitext */
  organisation?: string
  drohne?: string
  pilot?: string
  /** Funkrufname/Telefon */
  kontakt?: string
  status: TeamStatus
  /** wann der Status zuletzt gesetzt wurde (nicht die Position) */
  statusZeit?: ISODate
  /** Standort des Teams (Handy-GPS oder von Hand gesetzt); ohne `quelle` = GPS */
  position?: GeoPunkt & { genauigkeitM?: number; zeit: ISODate; quelle?: 'gps' | 'manuell' }
  /** Supabase-User-ID */
  aktualisiertVon?: string
}

export type LageObjektArt = 'poi' | 'gefahr' | 'sperrzone' | 'suchgebiet' | 'startpunkt' | 'befund'

/** Symbol einer Punkt-Markierung (features/einsatzleitung/symbole.ts) */
export type LageSymbol =
  | 'poi'
  | 'person'
  | 'fund'
  | 'einsatzleitung'
  | 'sammelplatz'
  | 'bereitstellung'
  | 'fahrzeug'
  | 'hubschrauber'
  | 'wasser'
  | 'brand'
  | 'gefahr'
  | 'sperre'
  | 'funk'
  | 'kamera'
  | 'info'
  | 'startpunkt'

export type LageGeometrie = ({ typ: 'punkt' } & GeoPunkt) | { typ: 'polygon'; punkte: GeoPunkt[] }

export interface LageObjekt {
  id: ID
  orgId: ID
  lageId: ID
  art: LageObjektArt
  name: string
  geometrie: LageGeometrie
  /** nur Punkte; fehlt = Symbol der Art */
  symbol?: LageSymbol
  /** #rrggbb */
  farbe?: string
  notiz?: string
  /** optional; Fotos sind auch über LageMedium.objektId verknüpft */
  mediumIds?: ID[]
  /** Ersteller (nur für die Anzeige von „Bearbeiten“; verbindlich prüft der Server created_by) */
  erstelltVon?: string
}

export type AuftragArt = 'suche' | 'erkundung' | 'waermebild' | 'dokumentation' | 'sonstiges'
export type AuftragPrioritaet = 'normal' | 'hoch' | 'dringend'
export type AuftragStatus = 'offen' | 'in_arbeit' | 'erledigt' | 'abgebrochen'

export interface Auftrag {
  id: ID
  orgId: ID
  lageId: ID
  /** Team */
  einsatzId?: ID
  art: AuftragArt
  /** LageObjekt */
  gebietId?: ID
  prioritaet: AuftragPrioritaet
  hinweise?: string
  status: AuftragStatus
  erteiltVon: string
  erteiltAm: ISODate
  /** nur anhängen */
  statusVerlauf: { zeit: ISODate; status: AuftragStatus; von: string; userId?: string }[]
}

export type TagebuchArt = 'eintrag' | 'status' | 'auftrag' | 'befund' | 'system'

/** Lagetagebuch – unveränderlich (nur anhängen) */
export interface LageTagebuch {
  id: ID
  orgId: ID
  lageId: ID
  zeit: ISODate
  autor: string
  userId?: string
  text: string
  art: TagebuchArt
}

/** Metadaten eines Fotos (Datei im privaten Storage-Bucket `lage-medien`) */
export interface LageMedium {
  id: ID
  orgId: ID
  lageId: ID
  objektId?: ID
  /** `<orgId>/<lageId>/<id>.jpg` */
  pfad: string
  erstelltAm: ISODate
  /** = erstelltAm + 7 Tage */
  loeschenAb: ISODate
  mime: string
  groesse: number
}

// ---------------------------------------------------------------- Checklisten-Vorlagen

export type ChecklistPhase =
  | 'vorbereitung'
  | 'vorflug'
  | 'betrieb'
  | 'zwischen'
  | 'einsatzende'
  | 'nachkontrolle'

export type ChecklistItemTyp =
  | 'check' // Häkchen (boolean)
  | 'text' // Freitext (string)
  | 'zahl' // number
  | 'zeit' // ISO-Zeitpunkt
  | 'janein' // 'ja' | 'nein'
  | 'auswahl' // eine Option (string = option.id)
  | 'mehrfach' // mehrere Optionen (string[])

export type ChecklistAntwort = boolean | string | number | string[] | null

export interface ChecklistOption {
  id: string
  label: string
  /** Wenn gewählt: weitere Felder anzeigen (z. B. "Freigabe durch") */
  folgeFelder?: ChecklistItem[]
  /** Wenn gewählt: automatisch Mangel/Wartungsbedarf am Gerät anlegen */
  erzeugtMangel?: boolean
}

export interface ChecklistItem {
  id: string
  /** Laufende Nummer laut Formular, z. B. "16" */
  nr?: string
  label: string
  typ: ChecklistItemTyp
  pflicht?: boolean
  hinweis?: string
  einheit?: string
  optionen?: ChecklistOption[]
  /** Unterpunkte (z. B. Punkt 16 hat viele Einzel-Checks) */
  unterpunkte?: ChecklistItem[]
}

export interface ChecklistSektion {
  id: string
  titel: string
  phase: ChecklistPhase
  hinweis?: string
  items: ChecklistItem[]
}

export interface ChecklistVorlage {
  id: string // z. B. "bfv-checkliste-v9"
  name: string
  version: string
  quelle: string
  sektionen: ChecklistSektion[]
}

export interface NotfallSzenario {
  nr: number
  vorfall: string
  beschreibung?: string
  reaktionen: { verhalten: string; massnahme: string; siehe?: number }[]
}

export interface WartungsVorlageItem {
  id: string
  label: string
  /** 'monatlich' | 'quartal' | 'halbjahr' */
  intervall: 'monatlich' | 'quartal' | 'halbjahr'
}

// ---------------------------------------------------------------- Einstellungen

export interface AppEinstellung {
  key: string
  value: unknown
}
