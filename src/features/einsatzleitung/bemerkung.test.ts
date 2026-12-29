import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { trennlinie, umschliessen, zeilenFormat } from './bemerkung'
import { Formatiert } from './Formatiert'

/** HTML ohne Klassen, damit die Struktur lesbar bleibt */
const html = (text: string) =>
  renderToStaticMarkup(createElement(Formatiert, { text }))
    .replace(/ class="[^"]*"/g, '')
    .replace(/^<div>|<\/div>$/g, '')

describe('Formatierung', () => {
  it('fett, kursiv, unterstrichen, auch verschachtelt', () => {
    expect(html('**fett** *kursiv* __unter__')).toBe('<p><strong>fett</strong> <em>kursiv</em> <u>unter</u></p>')
    expect(html('***beides***')).toBe('<p><strong><em>beides</em></strong></p>')
    expect(html('**a *b* c**')).toBe('<p><strong>a <em>b</em> c</strong></p>')
    expect(html('*a **b***')).toBe('<p><em>a <strong>b</strong></em></p>')
    expect(html('Wald**gebiet**')).toBe('<p>Wald<strong>gebiet</strong></p>')
  })
  it('Überschriften, Listen, Linie, Zeilenumbrüche', () => {
    expect(html('# A\n## B\n- x\n- y\n---\nz1\nz2')).toBe('<h3>A</h3><h4>B</h4><ul><li>x</li><li>y</li></ul><hr/><p>z1<br/>z2</p>')
    expect(html('1. a\n2. b')).toBe('<ol><li value="1">a</li><li value="2">b</li></ol>')
  })
  it.each(['Waldgebiet, steil', '5 * 3 * 2 = 30', 'a*b*c', 'datei__name__neu', 'Kanal #1', '#1 Sektor', '-5 Grad', '** offen', 'ein * Stern', '****', '___x___'])(
    'lässt Klartext unverändert: %s',
    (s) => expect(html(s)).toBe(`<p>${s}</p>`),
  )
  it('behält getippte Nummern', () => {
    expect(html('29. Dezember Alarm')).toBe('<ol><li value="29">Dezember Alarm</li></ol>')
  })
  it.each(['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '**<iframe srcdoc="x">**', '[klick](javascript:alert(1))', 'javascript:alert(1)', 'https://example.org'])(
    'zeigt %s nur als Text',
    (s) => {
      const h = html(s)
      expect(h).not.toMatch(/<(script|img|iframe|a)[\s>]/)
      expect(h).toContain(s.replace(/\*\*/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'))
    },
  )
  it('bleibt bei sehr vielen Marken schnell und flach', () => {
    const start = performance.now()
    for (const s of ['*'.repeat(10000), '**a '.repeat(2500), ' *a'.repeat(3300), '__a **b *c '.repeat(900), 'a** '.repeat(2500), '\n'.repeat(10000)]) html(s)
    expect(performance.now() - start).toBeLessThan(2000)
  })
})

const a = (text: string, start = 0, ende = text.length) => ({ text, start, ende })

describe('Werkzeugleiste', () => {
  it('setzt und entfernt Marken', () => {
    expect(umschliessen(a('ab cd', 3, 5), '**')).toEqual({ text: 'ab **cd**', start: 5, ende: 7 })
    expect(umschliessen(a('ab **cd**', 5, 7), '**')).toEqual({ text: 'ab cd', start: 3, ende: 5 })
    expect(umschliessen(a('**cd**'), '**').text).toBe('cd')
    expect(umschliessen(a('**cd**', 2, 4), '*').text).toBe('***cd***')
    expect(umschliessen(a('***cd***', 3, 5), '*').text).toBe('**cd**')
    expect(umschliessen(a('**cd**'), '*').text).toBe('***cd***')
    expect(umschliessen(a('x cd ', 1, 5), '__').text).toBe('x __cd__ ')
  })
  it('ohne Auswahl: Cursor zwischen die Marken', () => {
    expect(umschliessen(a('ab', 1, 1), '**')).toEqual({ text: 'a****b', start: 3, ende: 3 })
  })
  it('mehrere Zeilen einzeln', () => {
    expect(umschliessen(a('- a\n\nb'), '**').text).toBe('- **a**\n\n**b**')
  })
  it('Zeilenformate umschalten', () => {
    expect(zeilenFormat(a('a\nb'), 'nummern').text).toBe('1. a\n2. b')
    expect(zeilenFormat(a('1. a\n2. b'), 'liste').text).toBe('- a\n- b')
    expect(zeilenFormat(a('- a\n- b'), 'liste').text).toBe('a\nb')
    expect(zeilenFormat(a('x\nTitel\ny', 4, 4), 'titel')).toEqual({ text: 'x\n## Titel\ny', start: 7, ende: 7 })
    expect(zeilenFormat(a('', 0, 0), 'liste')).toEqual({ text: '- ', start: 2, ende: 2 })
  })
  it('Trennlinie als eigene Zeile', () => {
    expect(trennlinie(a('ab\ncd', 1, 1))).toEqual({ text: 'ab\n---\ncd', start: 7, ende: 7 })
    expect(trennlinie(a('', 0, 0)).text).toBe('---\n')
  })
})
