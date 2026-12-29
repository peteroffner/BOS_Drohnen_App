import { describe, expect, it } from 'vitest'
import { ART_SYMBOL, istSymbol, SYMBOL_SCHLUESSEL, SYMBOLE, symbolInhalt } from './symbole'

describe('Symbole', () => {
  it('liefert das gewählte Symbol', () => {
    expect(symbolInhalt('person', 'poi')).toBe(SYMBOLE.person.inhalt)
  })
  it('ohne bzw. mit unbekanntem Schlüssel: Symbol der Art', () => {
    for (const s of [undefined, '', 'xyz', '<img src=x>', 'toString', '__proto__', 5]) expect(symbolInhalt(s, 'gefahr')).toBe(ART_SYMBOL.gefahr)
    expect(symbolInhalt(undefined, 'constructor' as never)).toBe(ART_SYMBOL.poi)
    expect(istSymbol('constructor')).toBe(false)
  })
  it('Liste entspricht der Server-Whitelist (Migration …000020)', async () => {
    const sql = Object.values(import.meta.glob('../../../supabase/migrations/20261229000020_*.sql', { query: '?raw', import: 'default', eager: true }))[0] as string
    const liste = sql.match(/d ->> 'symbol' not in \(([^)]+)\)/)![1].match(/[a-z]+/g)!
    expect([...liste].sort()).toEqual([...SYMBOL_SCHLUESSEL].sort())
  })
})
