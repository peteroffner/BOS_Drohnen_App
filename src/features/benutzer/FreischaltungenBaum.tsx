import { useEffect, useRef } from 'react'
import { cx } from '../../components/ui'
import {
  FREIGABE_BAUM,
  funktionAn,
  funktionSchalten,
  modulSchalten,
  modulZustand,
  schaltbareFunktionen,
  type ModulZustand,
} from '../../lib/freigaben'
import type { Rolle } from '../../lib/rechte'

/** Checkbox mit drittem Zustand „teilweise“ (indeterminate), Touch-Fläche ≥ 44 px. */
function ModulBox({ zustand, label, onChange }: { zustand: ModulZustand; label: string; onChange: (an: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = zustand === 'teilweise'
  }, [zustand])
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      aria-checked={zustand === 'teilweise' ? 'mixed' : zustand === 'an'}
      className="h-6 w-6 shrink-0 accent-rot-700"
      checked={zustand === 'an'}
      onChange={() => onChange(zustand === 'aus')}
    />
  )
}

/**
 * Baum der Freischaltungen: Module mit ihren Funktionen. `entzogen` ist die Liste der
 * entzogenen Schlüssel; Funktionen, die die Rolle nicht erlaubt, sind ausgegraut.
 */
export function FreischaltungenBaum({ rolle, entzogen, onChange }: { rolle: Rolle; entzogen: string[]; onChange: (neu: string[]) => void }) {
  return (
    <ul className="flex flex-col gap-3" data-testid="freischaltungen-baum">
      {FREIGABE_BAUM.map((m) => {
        const zustand = modulZustand(m, rolle, entzogen)
        const modulAus = entzogen.includes(m.key)
        const schaltbar = schaltbareFunktionen(m, rolle)
        return (
          <li key={m.key} className="rounded-md border border-linie" data-modul={m.key} data-zustand={zustand}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
              <ModulBox zustand={zustand} label={`Modul ${m.label}`} onChange={(an) => onChange(modulSchalten(m, entzogen, an))} />
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-dunkel">{m.label}</span>
                <span className="block text-xs text-gray-600">{m.beschreibung}</span>
              </span>
              <span className="text-xs font-semibold text-gray-600">{zustand === 'an' ? 'an' : zustand === 'aus' ? 'aus' : 'teilweise'}</span>
            </label>
            {m.funktionen.length > 0 && (
              <ul className="border-t border-linie bg-flaeche/50 py-1 pl-10 pr-3">
                {m.funktionen.map((f) => {
                  const rolleErlaubt = schaltbar.some((s) => s.key === f.key)
                  const an = funktionAn(m, f, rolle, entzogen)
                  const gesperrt = !rolleErlaubt || modulAus
                  return (
                    <li key={f.key}>
                      <label className={cx('flex min-h-11 items-center gap-3 py-1', gesperrt ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
                        <input
                          type="checkbox"
                          className="h-6 w-6 shrink-0 accent-rot-700"
                          aria-label={f.label}
                          checked={an}
                          disabled={gesperrt}
                          onChange={(e) => onChange(funktionSchalten(m, f.key, entzogen, e.target.checked))}
                        />
                        <span className="min-w-0 flex-1 text-sm">
                          {f.label}
                          {!rolleErlaubt && <span className="block text-xs italic text-gray-600">Rolle erlaubt das nicht</span>}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
          </li>
        )
      })}
    </ul>
  )
}
