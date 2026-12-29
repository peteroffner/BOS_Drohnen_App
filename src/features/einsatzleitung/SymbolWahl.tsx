import { cx } from '../../components/ui'
import type { LageObjektArt, LageSymbol } from '../../db/types'
import { SYMBOL_SCHLUESSEL, SYMBOLE, symbolInhalt } from './symbole'

/** Raster der Symbole für Punkt-Markierungen; „Standard“ = Symbol der Art */
export function SymbolWahl({ wert, art, onChange }: { wert: LageSymbol | undefined; art: LageObjektArt; onChange: (s: LageSymbol | undefined) => void }) {
  const eintraege = [undefined, ...SYMBOL_SCHLUESSEL]
  return (
    <fieldset>
      <legend className="label">Symbol</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {eintraege.map((s) => (
          <button
            key={s ?? 'standard'}
            type="button"
            aria-pressed={wert === s}
            onClick={() => onChange(s)}
            className={cx(
              'flex min-h-16 min-w-11 flex-col items-center justify-center gap-1 rounded-lg border-2 px-1 py-1 text-center text-xs font-semibold leading-tight',
              wert === s ? 'border-rot-700 bg-rot-50 text-rot-700' : 'border-linie bg-white hover:bg-flaeche',
            )}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              // nur feste Zeichenketten aus symbole.ts
              dangerouslySetInnerHTML={{ __html: symbolInhalt(s, art) }}
            />
            <span className="max-w-full hyphens-auto break-words">{s ? SYMBOLE[s].label : 'Standard'}</span>
          </button>
        ))}
      </div>
    </fieldset>
  )
}
