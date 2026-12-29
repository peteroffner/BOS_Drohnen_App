/** Koordinatenfeld mit „Aktuelle Position“, Fehlermeldung und Warnung bei weit entfernten Punkten */
import { LocateFixed } from 'lucide-react'
import { useState } from 'react'
import { Button, TextInput } from '../../components/ui'
import { fmtKoordinaten, koordinatenParsen, regionHinweis } from './koordinaten'

export function KoordinatenEingabe({ wert, onChange }: { wert: string; onChange: (v: string) => void }) {
  const [sucht, setSucht] = useState(false)
  const [gpsFehler, setGpsFehler] = useState('')
  const { punkt, fehler } = koordinatenParsen(wert)
  const hinweis = punkt && regionHinweis(punkt)

  const position = () => {
    setGpsFehler('')
    if (!navigator.geolocation) return setGpsFehler('Dieses Gerät kann den Standort nicht bestimmen.')
    setSucht(true)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setSucht(false)
        onChange(fmtKoordinaten({ lat: p.coords.latitude, lng: p.coords.longitude }))
      },
      () => {
        setSucht(false)
        setGpsFehler('Standort nicht verfügbar – bitte Berechtigung prüfen oder Koordinaten eintippen.')
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <TextInput
        label="Koordinaten (Breite, Länge)"
        value={wert}
        placeholder="47.87512, 15.89344"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={120}
        onChange={(e) => onChange(e.target.value)}
      />
      {wert.trim() && fehler && <p className="text-xs font-semibold text-fehler">{fehler}</p>}
      {hinweis && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md bg-warn-bg px-2 py-1 text-xs font-semibold text-warn">
          <span>{hinweis.text}</span>
          {hinweis.tausch && (
            <Button variant="secondary" onClick={() => onChange(fmtKoordinaten(hinweis.tausch!))}>
              Tauschen
            </Button>
          )}
        </div>
      )}
      <Button variant="secondary" className="self-start" icon={<LocateFixed size={18} />} disabled={sucht} onClick={position}>
        {sucht ? 'Standort wird bestimmt …' : 'Aktuelle Position'}
      </Button>
      {gpsFehler && <p className="text-xs font-semibold text-fehler">{gpsFehler}</p>}
    </div>
  )
}
