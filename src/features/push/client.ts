/** Web Push im Browser aktivieren/deaktivieren (nur Cloud-Modus). */
import { supabase } from '../../lib/supabase'
import { istIos, schluesselBytes } from './logik'

export type PushStatus = 'aktiv' | 'inaktiv' | 'blockiert' | 'nicht-unterstuetzt' | 'nicht-eingerichtet'

const unterstuetzt = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** iPhone/iPad im Browser-Tab: Push geht erst, wenn die App vom Home-Bildschirm gestartet wird */
export const iosOhneHomescreen = () =>
  istIos(navigator.userAgent, navigator.maxTouchPoints) &&
  !(window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)

async function aboLesen(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

export async function pushStatus(): Promise<PushStatus> {
  if (!supabase || !unterstuetzt()) return 'nicht-unterstuetzt'
  if (Notification.permission === 'denied') return 'blockiert'
  const abo = Notification.permission === 'granted' ? await aboLesen() : null
  if (abo) {
    // nur aktiv, wenn der Server das Abo für DIESEN Benutzer kennt (offline: annehmen)
    const { data, error } = await supabase.from('push_abos').select('id').eq('endpoint', abo.endpoint).maybeSingle()
    if (data || error) return 'aktiv'
  }
  const { data: schluessel, error } = await supabase.rpc('push_public_key')
  return !error && !schluessel ? 'nicht-eingerichtet' : 'inaktiv'
}

/** Nur direkt aus einem Klick aufrufen: die Berechtigungsabfrage braucht die Benutzergeste (iOS). */
export async function pushAktivieren(): Promise<PushStatus> {
  if (!supabase || !unterstuetzt()) return 'nicht-unterstuetzt'
  const erlaubnis = await Notification.requestPermission()
  if (erlaubnis !== 'granted') return erlaubnis === 'denied' ? 'blockiert' : 'inaktiv'

  const { data: schluessel, error } = await supabase.rpc('push_public_key')
  if (error) throw new Error('Server nicht erreichbar – bitte mit Internetverbindung erneut versuchen.')
  if (typeof schluessel !== 'string' || !schluessel) return 'nicht-eingerichtet'

  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, ab) => setTimeout(() => ab(new Error('Die App ist noch nicht bereit – bitte neu laden.')), 10_000)),
  ])
  const key = schluesselBytes(schluessel)
  let abo = await reg.pushManager.getSubscription()
  // Abo mit einem früheren Server-Schlüssel ist wertlos
  const alt = abo?.options.applicationServerKey
  if (abo && alt && new Uint8Array(alt).join() !== key.join()) {
    await abo.unsubscribe()
    abo = null
  }
  abo ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })

  const { keys } = abo.toJSON()
  const { error: speichern } = await supabase.rpc('push_abo_speichern', {
    p_endpoint: abo.endpoint,
    p_p256dh: keys?.p256dh ?? '',
    p_auth: keys?.auth ?? '',
  })
  if (speichern) {
    await abo.unsubscribe()
    throw new Error('Das Abo konnte nicht gespeichert werden.')
  }
  return 'aktiv'
}

/** Abo im Browser und am Server entfernen. Auch offline wird im Browser abgemeldet. */
export async function pushDeaktivieren(): Promise<void> {
  if (!supabase || !unterstuetzt()) return
  const abo = await aboLesen()
  if (!abo) return
  const { endpoint } = abo
  // zuerst lokal: danach meldet der Push-Dienst das Abo als abgelaufen, der Server räumt es auf
  await abo.unsubscribe()
  await supabase.rpc('push_abo_loeschen', { p_endpoint: endpoint })
}
