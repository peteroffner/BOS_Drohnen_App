import { Bell, BellOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, Button, Card } from '../../components/ui'
import { CLOUD } from '../../lib/supabase'
import { iosOhneHomescreen, pushAktivieren, pushDeaktivieren, pushStatus, type PushStatus } from './client'

const ANZEIGE: Record<PushStatus, { farbe: 'grau' | 'rot' | 'gelb' | 'gruen'; titel: string; text: string }> = {
  aktiv: { farbe: 'gruen', titel: 'Aktiv', text: 'Dieses Gerät erhält Benachrichtigungen.' },
  inaktiv: { farbe: 'grau', titel: 'Aus', text: 'Dieses Gerät erhält keine Benachrichtigungen.' },
  blockiert: { farbe: 'rot', titel: 'Blockiert', text: 'Benachrichtigungen sind für diese Seite gesperrt. Bitte in den Browser- bzw. Geräteeinstellungen erlauben.' },
  'nicht-unterstuetzt': { farbe: 'grau', titel: 'Nicht unterstützt', text: 'Dieser Browser unterstützt keine Push-Benachrichtigungen.' },
  'nicht-eingerichtet': { farbe: 'gelb', titel: 'Noch nicht eingerichtet', text: 'Der Administrator muss die Benachrichtigungen am Server noch einrichten.' },
}

/** Einstellungen-Karte; im lokalen Modus (ohne Server) ausgeblendet. */
export function BenachrichtigungenKarte() {
  const [status, setStatus] = useState<PushStatus>()
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState('')

  useEffect(() => {
    if (!CLOUD) return
    let aktiv = true
    void pushStatus()
      .catch((): PushStatus => 'inaktiv')
      .then((s) => aktiv && setStatus(s))
    return () => {
      aktiv = false
    }
  }, [])

  if (!CLOUD) return null

  const ausfuehren = async (aktion: () => Promise<PushStatus>) => {
    setLaeuft(true)
    setFehler('')
    try {
      setStatus(await aktion())
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Das hat nicht geklappt.')
    } finally {
      setLaeuft(false)
    }
  }
  const a = status && ANZEIGE[status]

  return (
    <Card title="Benachrichtigungen">
      <p className="mb-3 text-sm text-gray-600">Erinnerung, bevor Fotos der Einsatzleitung nach spätestens 7 Tagen automatisch gelöscht werden.</p>
      {a && (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-sm" role="status">
          <Badge color={a.farbe}>{a.titel}</Badge>
          <span>{a.text}</span>
        </p>
      )}
      {iosOhneHomescreen() && (
        <p className="mb-3 rounded-md bg-flaeche p-3 text-sm">
          iPhone/iPad: Benachrichtigungen gehen nur, wenn die App über „Teilen → Zum Home-Bildschirm“ hinzugefügt und von dort geöffnet wird
          (ab iOS 16.4).
        </p>
      )}
      {fehler && <p className="mb-3 text-sm text-fehler">{fehler}</p>}
      {status === 'inaktiv' && (
        <Button icon={<Bell size={18} />} disabled={laeuft} onClick={() => void ausfuehren(pushAktivieren)}>
          Aktivieren
        </Button>
      )}
      {status === 'aktiv' && (
        <Button
          variant="secondary"
          icon={<BellOff size={18} />}
          disabled={laeuft}
          onClick={() =>
            void ausfuehren(async () => {
              await pushDeaktivieren()
              return 'inaktiv'
            })
          }
        >
          Deaktivieren
        </Button>
      )}
    </Card>
  )
}
