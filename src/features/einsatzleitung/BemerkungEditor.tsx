/** Textfeld mit Werkzeugleiste und Vorschau (am Handy umschaltbar, am PC darunter) */
import { Bold, Heading, Italic, List, ListOrdered, Minus, Underline, type LucideIcon } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { cx, Segmented } from '../../components/ui'
import { trennlinie, umschliessen, zeilenFormat, type Auswahl } from './bemerkung'
import { Formatiert } from './Formatiert'
import { MAX_BEMERKUNG } from './logik'

const WERKZEUGE: { name: string; icon: LucideIcon; anwenden: (a: Auswahl) => Auswahl }[] = [
  { name: 'Fett (Strg+B)', icon: Bold, anwenden: (a) => umschliessen(a, '**') },
  { name: 'Kursiv (Strg+I)', icon: Italic, anwenden: (a) => umschliessen(a, '*') },
  { name: 'Unterstrichen', icon: Underline, anwenden: (a) => umschliessen(a, '__') },
  { name: 'Überschrift', icon: Heading, anwenden: (a) => zeilenFormat(a, 'titel') },
  { name: 'Aufzählung', icon: List, anwenden: (a) => zeilenFormat(a, 'liste') },
  { name: 'Nummerierte Liste', icon: ListOrdered, anwenden: (a) => zeilenFormat(a, 'nummern') },
  { name: 'Trennlinie', icon: Minus, anwenden: trennlinie },
]

export function BemerkungEditor({ label, wert, onChange }: { label: string; wert: string; onChange: (v: string) => void }) {
  const id = useId()
  const feld = useRef<HTMLTextAreaElement>(null)
  const auswahl = useRef<Auswahl>(undefined)
  const [ansicht, setAnsicht] = useState<'bearbeiten' | 'vorschau'>('bearbeiten')
  const vorschau = ansicht === 'vorschau'

  // nach dem Neuzeichnen Markierung/Cursor wiederherstellen
  useLayoutEffect(() => {
    const a = auswahl.current
    if (!a || !feld.current) return
    auswahl.current = undefined
    feld.current.focus()
    feld.current.setSelectionRange(a.start, a.ende)
  })

  const anwenden = (fn: (a: Auswahl) => Auswahl) => {
    const f = feld.current
    if (!f) return
    const neu = fn({ text: wert, start: f.selectionStart, ende: f.selectionEnd })
    if (neu.text.length > MAX_BEMERKUNG || neu.text === wert) return
    auswahl.current = neu
    onChange(neu.text)
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="lg:hidden">
        <Segmented
          label="Ansicht"
          value={ansicht}
          onChange={setAnsicht}
          options={[
            { value: 'bearbeiten', label: 'Bearbeiten' },
            { value: 'vorschau', label: 'Vorschau' },
          ]}
        />
      </div>
      <div className={cx('flex-col gap-1 lg:flex', vorschau ? 'hidden' : 'flex')}>
        <div role="toolbar" aria-label="Formatierung" className="flex flex-wrap gap-1">
          {WERKZEUGE.map(({ name, icon: Icon, anwenden: fn }) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              title={name}
              className="flex h-11 w-11 items-center justify-center rounded-md border border-linie bg-white hover:bg-flaeche"
              // Fokus und Markierung im Textfeld behalten
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => anwenden(fn)}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
        <textarea
          id={id}
          ref={feld}
          className="input"
          rows={8}
          maxLength={MAX_BEMERKUNG}
          value={wert}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            const taste = e.key.toLowerCase()
            if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (taste !== 'b' && taste !== 'i')) return
            e.preventDefault()
            anwenden((a) => umschliessen(a, taste === 'b' ? '**' : '*'))
          }}
        />
        <p className="text-right text-xs text-gray-600 tabular-nums">
          {wert.length} / {MAX_BEMERKUNG}
        </p>
      </div>
      <div className={cx('rounded-md border border-linie bg-flaeche p-2 lg:block', vorschau ? 'block' : 'hidden')} data-testid="vorschau">
        <p className="mb-1 hidden text-xs text-gray-600 lg:block">Vorschau</p>
        {wert.trim() ? <Formatiert text={wert.trim()} /> : <p className="text-sm text-gray-600">Noch kein Text.</p>}
      </div>
    </div>
  )
}
