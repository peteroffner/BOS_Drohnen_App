import { describe, expect, it } from 'vitest'
import { darf, modulErlaubt, AKTION_MODUL, type Aktion } from './rechte'
import {
  entzogenBereinigen,
  entzogenZusammenfassung,
  FREIGABE_BAUM,
  funktionAn,
  funktionSchalten,
  modulSchalten,
  modulZustand,
  MODUL_SCHLUESSEL,
} from './freigaben'

const modul = (key: string) => FREIGABE_BAUM.find((m) => m.key === key)!

describe('Baum-Ableitung', () => {
  it('jede Aktion steht in genau einem Modul', () => {
    const alle = FREIGABE_BAUM.flatMap((m) => m.funktionen.map((f) => f.key))
    expect(new Set(alle).size).toBe(alle.length)
    expect(alle.sort()).toEqual(Object.keys(AKTION_MODUL).sort())
    for (const m of FREIGABE_BAUM) for (const f of m.funktionen) expect(AKTION_MODUL[f.key]).toBe(m.key)
  })
  it('Schlüssel entsprechen dem Server-Muster', () => {
    const muster = /^([a-z]+\.)?[a-z_]+$/
    for (const k of [...MODUL_SCHLUESSEL, ...Object.keys(AKTION_MODUL)]) expect(k).toMatch(muster)
    expect(FREIGABE_BAUM.length).toBe(10)
  })
})

describe('Zustand (dreistufig)', () => {
  const einsaetze = modul('modul.einsaetze')
  it('an, teilweise, aus', () => {
    expect(modulZustand(einsaetze, 'teamleiter', [])).toBe('an')
    expect(modulZustand(einsaetze, 'teamleiter', ['einsatz.anlegen'])).toBe('teilweise')
    expect(modulZustand(einsaetze, 'teamleiter', ['modul.einsaetze'])).toBe('aus')
  })
  it('alle schaltbaren Funktionen entzogen = aus (nur Funktionen der Rolle zählen)', () => {
    // Pilot darf: anlegen, eigene_bearbeiten, nachtrag
    expect(modulZustand(einsaetze, 'pilot', ['einsatz.anlegen', 'einsatz.eigene_bearbeiten'])).toBe('teilweise')
    expect(modulZustand(einsaetze, 'pilot', ['einsatz.anlegen', 'einsatz.eigene_bearbeiten', 'einsatz.nachtrag'])).toBe('aus')
    // Entzug einer Funktion, die die Rolle nicht hat, ändert nichts
    expect(modulZustand(einsaetze, 'pilot', ['einsatz.endgueltig_loeschen'])).toBe('an')
  })
  it('Modul ohne Funktionen: nur an/aus', () => {
    expect(modulZustand(modul('modul.karte'), 'leser', [])).toBe('an')
    expect(modulZustand(modul('modul.karte'), 'leser', ['modul.karte'])).toBe('aus')
  })
  it('funktionAn: Rolle, Modul und Funktion müssen passen', () => {
    const f = einsaetze.funktionen.find((x) => x.key === 'einsatz.anlegen')!
    expect(funktionAn(einsaetze, f, 'pilot', [])).toBe(true)
    expect(funktionAn(einsaetze, f, 'leser', [])).toBe(false)
    expect(funktionAn(einsaetze, f, 'pilot', ['einsatz.anlegen'])).toBe(false)
    expect(funktionAn(einsaetze, f, 'pilot', ['modul.einsaetze'])).toBe(false)
  })
})

describe('Schalten', () => {
  const geraete = modul('modul.geraete')
  it('Modul aus: Funktionsschlüssel werden durch den Modulschlüssel ersetzt', () => {
    expect(modulSchalten(geraete, ['geraet.verleihen', 'termin.verwalten'], false).sort()).toEqual(['modul.geraete', 'termin.verwalten'])
  })
  it('Modul an: Modul- und Funktionsschlüssel entfernt, anderes bleibt', () => {
    expect(modulSchalten(geraete, ['modul.geraete', 'mangel.anlegen', 'modul.karte'], true)).toEqual(['modul.karte'])
  })
  it('Funktion schalten; bei ausgeschaltetem Modul wirkungslos', () => {
    expect(funktionSchalten(geraete, 'geraet.verleihen', [], false)).toEqual(['geraet.verleihen'])
    expect(funktionSchalten(geraete, 'geraet.verleihen', ['geraet.verleihen'], true)).toEqual([])
    expect(funktionSchalten(geraete, 'geraet.verleihen', ['modul.geraete'], true)).toEqual(['modul.geraete'])
  })
  it('bereinigen: unbekannt, doppelt, überflüssig, Rolle', () => {
    expect(
      entzogenBereinigen(['x.y', 'modul.geraete', 'geraet.verleihen', 'modul.karte', 'modul.karte', 'einsatz.endgueltig_loeschen', 'termin.verwalten'], 'teamleiter'),
    ).toEqual(['modul.geraete', 'modul.karte', 'termin.verwalten'])
  })
})

describe('darf mit entzogen', () => {
  it('Rolle bleibt Obergrenze, entzogen schränkt nur ein', () => {
    expect(darf('pilot', 'einsatz.anlegen', [])).toBe(true)
    expect(darf('pilot', 'einsatz.anlegen', ['einsatz.anlegen'])).toBe(false)
    expect(darf('pilot', 'einsatz.anlegen', ['modul.einsaetze'])).toBe(false)
    expect(darf('pilot', 'einsatz.anlegen', ['modul.karte'])).toBe(true)
    expect(darf('leser', 'einsatz.anlegen', [])).toBe(false)
  })
  it('Administrator und lokaler Modus sind nie eingeschränkt', () => {
    expect(darf('admin', 'einsatz.anlegen', ['modul.einsaetze', 'einsatz.anlegen'])).toBe(true)
    expect(darf(null, 'einsatz.anlegen', ['modul.einsaetze'])).toBe(true)
    expect(darf(undefined, 'export' as Aktion, ['modul.auswertung'])).toBe(true)
    expect(modulErlaubt('admin', 'modul.benutzer', ['modul.benutzer'])).toBe(true)
    expect(modulErlaubt(null, 'modul.karte', ['modul.karte'])).toBe(true)
  })
  it('modulErlaubt', () => {
    expect(modulErlaubt('teamleiter', 'modul.karte', ['modul.karte'])).toBe(false)
    expect(modulErlaubt('teamleiter', 'modul.karte', [])).toBe(true)
    expect(modulErlaubt('teamleiter', 'modul.karte', undefined)).toBe(true)
  })
})

describe('Zusammenfassung', () => {
  it('zählt Module und Funktionen', () => {
    expect(entzogenZusammenfassung([])).toBe('')
    expect(entzogenZusammenfassung(['modul.karte', 'einsatz.anlegen', 'export'])).toBe('1 Modul, 2 Funktionen eingeschränkt')
  })
})
