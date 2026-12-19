import { describe, expect, it } from 'vitest'
import { erzeugeDemodaten } from '../demo'
import { csvFeld, csvText, formelSchutz, flugbuchCsv, FLUGBUCH_CSV_KOPF } from './csv'
import { flugbuchZeilen } from './flugbuchZeilen'

describe('CSV', () => {
  it('maskiert Semikolon, Anführungszeichen und Zeilenumbrüche', () => {
    expect(csvFeld('a;b')).toBe('"a;b"')
    expect(csvFeld('sagt "hallo"')).toBe('"sagt ""hallo"""')
    expect(csvFeld('zwei\nZeilen')).toBe('"zwei\nZeilen"')
    expect(csvFeld(1.5)).toBe('1,5')
    expect(csvFeld(undefined)).toBe('')
  })
  it('entschärft Formel-Injection (= + - @ Tab CR), Zahlen bleiben Zahlen', () => {
    for (const bose of ['=1+1', '+43664123', '-2+3', '@SUM(A1)', '\tcmd', '\rcmd', '=HYPERLINK("http://x";"a")']) {
      expect(formelSchutz(bose)).toBe(`'${bose}`)
      expect(csvFeld(bose).replace(/^"/, '').startsWith("'")).toBe(true)
    }
    expect(csvFeld(-5)).toBe('-5')
    expect(csvFeld(-1.5)).toBe('-1,5')
    expect(csvFeld('Normaler Text = ok')).toBe('Normaler Text = ok')
    expect(csvFeld('12:30')).toBe('12:30')
    expect(csvText(['A'], [['=cmd|calc'], [3]])).toContain("'=cmd|calc\r\n3\r\n")
  })
  it('BOM, Semikolon, CRLF', () => {
    const t = csvText(['A', 'B'], [['ä', 'ö;ü']])
    expect(t.startsWith('﻿')).toBe(true)
    expect(t).toBe('﻿A;B\r\nä;"ö;ü"\r\n')
  })
  it('Flugbuch aus Demodaten: chronologisch nummeriert, alle Spalten', () => {
    const d = erzeugeDemodaten('org', new Date('2026-11-12T12:00:00'))
    const z = flugbuchZeilen(d.einsaetze, d)
    const anzahl = d.einsaetze.reduce((s, e) => s + e.fluege.length, 0)
    expect(z).toHaveLength(anzahl)
    expect(z.map((x) => x.nr)).toEqual(Array.from({ length: anzahl }, (_, i) => i + 1))
    expect(z[0].startIso < z[z.length - 1].startIso).toBe(true)
    expect(z.every((x) => x.pilot !== 'unbekannt' && x.geraet !== 'unbekannt')).toBe(true)
    const zeilen = flugbuchCsv(z).slice(1).trimEnd().split('\r\n')
    expect(zeilen).toHaveLength(anzahl + 1)
    expect(zeilen[0].split(';')).toEqual(FLUGBUCH_CSV_KOPF)
    expect(zeilen.some((l) => l.includes('Hornisse 1') && l.includes('VLOS'))).toBe(true)
  })

  it('Flugbuch: Startpunkt und Pilotwechsel aus den Demodaten, keine Spannungswerte', () => {
    const d = erzeugeDemodaten('org', new Date('2026-11-12T12:00:00'))
    const z = flugbuchZeilen(d.einsaetze, d)
    const mitWechsel = z.filter((x) => x.pilotwechsel)
    expect(mitWechsel).toHaveLength(1)
    expect(mitWechsel[0].pilot).toMatch(/Leitner.* → .*Huber/)
    expect(mitWechsel[0].pilotwechsel).toMatch(/\d{2}:\d{2} .*Leitner → \d{2}:\d{2} .*Huber/)
    const mitStart = z.filter((x) => x.startpunkt)
    expect(mitStart.length).toBeGreaterThan(2)
    expect(mitStart.some((x) => x.startpunkt.startsWith('Einsatzleitung'))).toBe(true)
    expect(mitStart[0].startpunkt).toMatch(/\d+[.,]\d+/)
    expect(z.every((x) => !x.bemerkungen.includes(' V'))).toBe(true)
    const csv = flugbuchCsv(z)
    expect(csv).toContain('Einsatzabschnitt 1')
    expect(csv).toContain(mitWechsel[0].pilotwechsel)
  })
})
