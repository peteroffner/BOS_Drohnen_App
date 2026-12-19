import { describe, expect, it } from 'vitest'
import { pruefeJsonSicherheit, sichereAnhangUrl, sichereBildUrl, sichereHttpUrl } from './sicherheit'

describe('sichereBildUrl', () => {
  it('lässt nur Rasterbilder als Base64 zu', () => {
    expect(sichereBildUrl('data:image/png;base64,iVBORw0KGgo=')).toBeDefined()
    expect(sichereBildUrl('data:image/jpeg;base64,/9j/4AAQ')).toBeDefined()
    for (const bose of ['javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png,<script>', 'https://evil/x.png', '', undefined, null])
      expect(sichereBildUrl(bose as string)).toBeUndefined()
  })
  it('Anhang: zusätzlich PDF', () => {
    expect(sichereAnhangUrl('data:application/pdf;base64,JVBERi0=')).toBeDefined()
    expect(sichereAnhangUrl('data:text/html;base64,AAAA')).toBeUndefined()
    expect(sichereAnhangUrl('javascript:alert(1)')).toBeUndefined()
  })
  it('http-URLs', () => {
    expect(sichereHttpUrl('https://example.org/a')).toBe('https://example.org/a')
    expect(sichereHttpUrl('javascript:alert(1)')).toBeUndefined()
    expect(sichereHttpUrl('data:text/html,x')).toBeUndefined()
  })
})

describe('pruefeJsonSicherheit', () => {
  it('erkennt gefährliche Schlüssel und zu tiefe Verschachtelung', () => {
    expect(pruefeJsonSicherheit(JSON.parse('{"a":[{"__proto__":{}}]}'))).toMatch(/__proto__/)
    expect(pruefeJsonSicherheit({ a: { constructor: 1 } })).toMatch(/constructor/)
    expect(pruefeJsonSicherheit({ a: [1, 'x', { b: null }] })).toBeNull()
    let tief: unknown = 1
    for (let i = 0; i < 60; i++) tief = { x: tief }
    expect(pruefeJsonSicherheit(tief)).toMatch(/verschachtelt/)
  })
})
