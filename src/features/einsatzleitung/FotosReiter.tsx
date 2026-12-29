import { Camera, Download } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui'
import type { LageMedium, LageObjekt } from '../../db/types'
import { fmtDatumZeit } from '../../lib/format'
import { CLOUD } from '../../lib/supabase'
import { BenachrichtigungenKarte } from '../push/BenachrichtigungenKarte'
import { pushStatus } from '../push/client'
import { fotosLaufenAb } from '../push/logik'
import { FOTOS_VERFUEGBAR, fotoHochladen, useFotoUrl, useLageMedien } from './data'
import { Fehler } from './Fehler'
import { FOTO_TAGE } from './logik'
import { useAktion, useUhr } from './ui'

/** Kamera bzw. Datei wählen; die Aufbereitung entfernt alle Metadaten */
export function FotoKnopf({ label, onDatei, disabled, className }: { label: string; onDatei: (f: File) => void; disabled?: boolean; className?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button className={className} icon={<Camera size={20} />} disabled={disabled} onClick={() => ref.current?.click()}>
        {label}
      </Button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) onDatei(f)
        }}
      />
    </>
  )
}

function Foto({ medium, objekt }: { medium: LageMedium; objekt?: LageObjekt }) {
  const { url, fehler } = useFotoUrl(medium)
  const zeit = fmtDatumZeit(medium.erstelltAm)
  return (
    <figure className="overflow-hidden rounded-lg border border-linie bg-white">
      {url ? (
        <img src={url} alt={objekt ? `Foto zu ${objekt.name}` : `Foto vom ${zeit}`} className="aspect-4/3 w-full bg-flaeche object-cover" />
      ) : (
        <div className="flex aspect-4/3 items-center justify-center bg-flaeche p-2 text-center text-sm text-gray-600">{fehler ?? 'Lädt …'}</div>
      )}
      <figcaption className="flex flex-col gap-1 p-2 text-xs">
        {objekt && <span className="break-words font-bold">{objekt.name}</span>}
        <span>{zeit}</span>
        {url && (
          <a
            href={url}
            download={`foto-${medium.erstelltAm.slice(0, 19).replace(/[^0-9T-]/g, '')}.jpg`}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-linie text-sm font-semibold"
          >
            <Download size={18} /> Herunterladen
          </a>
        )}
      </figcaption>
    </figure>
  )
}

/** Angebot, Push zu aktivieren (Erinnerung vor dem Löschen), solange nicht aktiv */
function PushAngebot() {
  const [zeigen, setZeigen] = useState(false)
  useEffect(() => {
    if (!CLOUD) return
    let aktiv = true
    pushStatus().then(
      (s) => aktiv && setZeigen(s !== 'aktiv'),
      () => aktiv && setZeigen(true),
    )
    return () => {
      aktiv = false
    }
  }, [])
  return zeigen ? <BenachrichtigungenKarte /> : null
}

export function FotosReiter({
  lageId,
  objekte,
  darfMelden,
  darfHochladen,
}: {
  lageId: string
  objekte: LageObjekt[]
  darfMelden: boolean
  /** nach dem Ende gibt es keine neuen Fotos */
  darfHochladen: boolean
}) {
  const medien = useLageMedien(lageId)
  const jetzt = useUhr(60_000)
  const { fehler, laeuft, ausfuehren } = useAktion()
  const bald = medien && fotosLaufenAb(medien, new Date(jetzt))[0]
  const frueheste = medien?.map((m) => m.loeschenAb).sort()[0]

  if (!FOTOS_VERFUEGBAR) return <p className="text-sm text-gray-600">Fotos sind nur mit Anmeldung (Cloud-Modus) verfügbar.</p>
  return (
    <div className="flex flex-col gap-3">
      {frueheste && (
        <p role={bald ? 'alert' : 'note'} className={bald ? 'rounded-md border border-amber-200 bg-warn-bg p-3 text-sm font-semibold text-warn' : 'text-sm text-gray-600'}>
          Fotos werden spätestens am {fmtDatumZeit(bald?.loeschenAb ?? frueheste)} gelöscht (max. {FOTO_TAGE} Tage) – bei Bedarf herunterladen.
        </p>
      )}
      {darfMelden ? (
        <>
          {darfHochladen && (
            <FotoKnopf label={laeuft ? 'Wird hochgeladen …' : 'Foto hinzufügen'} disabled={laeuft} onDatei={(f) => void ausfuehren(() => fotoHochladen(lageId, f))} />
          )}
          <Fehler text={fehler} />
          {medien?.length === 0 && <p className="text-sm text-gray-600">Noch keine Fotos.</p>}
          <div className="grid grid-cols-2 gap-2">
            {medien?.map((m) => (
              <Foto key={m.id} medium={m} objekt={objekte.find((o) => o.id === m.objektId || o.mediumIds?.includes(m.id))} />
            ))}
          </div>
        </>
      ) : (
        <p className="text-sm text-gray-600">Fotos ansehen dürfen nur Benutzer mit Melderecht.</p>
      )}
      <PushAngebot />
    </div>
  )
}
