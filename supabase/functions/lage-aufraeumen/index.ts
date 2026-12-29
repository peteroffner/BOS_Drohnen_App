// Supabase Edge Function „lage-aufraeumen“: löscht Fotos der Einsatzleitung nach spätestens
// 7 Tagen und erinnert vorher per Web Push. Aufruf nur durch pg_cron (Header x-cron-token).
// „Verify JWT“ ist ausgeschaltet – die Prüfung des Cron-Tokens ersetzt sie.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import webpush from 'npm:web-push@3.6.7'

const BUCKET = 'lage-medien'
const APP_BASIS = Deno.env.get('APP_BASIS') ?? '/BOS_Drohnen_App/'
const VAPID_KONTAKT = 'https://peteroffner.github.io/BOS_Drohnen_App/'
const STUNDE = 3_600_000
const MAX_ALTER = 7 * 24 * STUNDE
/** Abstand der Cron-Läufe: was bis zum nächsten Lauf fällig wird, wird schon jetzt gelöscht */
const VORLAUF = 12 * STUNDE
/** Erinnerung an Fotos, die beim Lauf in ca. 24 h gelöscht werden */
const ERINNERN_BIS = VORLAUF + 24 * STUNDE
const SEITE = 500
const PUSH_DIENSTE = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com|web\.push\.apple\.com)(:443)?\//

type Daten = Record<string, unknown>
type Medium = { id: string; org_id: string; data: Daten; deleted: boolean }
type Abo = { id: string; endpoint: string; p256dh: string; auth: string }

function antwort(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** Vergleich in konstanter Zeit (über SHA-256, damit auch die Länge nichts verrät) */
async function gleich(a: string, b: string): Promise<boolean> {
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [x, y] = await Promise.all([hash(a), hash(b)])
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')

/** Löschzeitpunkt: loeschenAb, aber nie später als 7 Tage nach der Aufnahme */
function ende(d: Daten): number {
  const werte = [Date.parse(text(d.loeschenAb)), Date.parse(text(d.erstelltAm)) + MAX_ALTER].filter(Number.isFinite)
  return werte.length ? Math.min(...werte) : NaN
}

/**
 * data kommt vom Client, gelöscht wird mit service_role: Der Pfad muss genau
 * <org_id der Zeile>/<lageId>/<datei> sein, sonst könnte eine Organisation fremde Dateien treffen.
 */
function eigenerPfad(m: Medium): string | null {
  const pfad = text(m.data.pfad)
  const teile = pfad.split('/')
  const ok = teile.length === 3 && teile[0] === m.org_id && teile[1] === text(m.data.lageId) &&
    teile.every((t) => t !== '' && t !== '.' && t !== '..' && !t.includes('\\'))
  return ok ? pfad : null
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return antwort(405, { fehler: 'Nur POST' })
  const token = req.headers.get('x-cron-token') ?? ''
  if (!token) return antwort(401, { fehler: 'Nicht berechtigt' })

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: config, error: configFehler } = await db
    .from('push_config')
    .select('cron_token, vapid_public, vapid_private')
    .eq('id', true)
    .single()
  if (configFehler || !config?.cron_token) return antwort(500, { fehler: 'Konfiguration fehlt' })
  if (!(await gleich(token, config.cron_token))) return antwort(401, { fehler: 'Nicht berechtigt' })

  const zahlen = { geloescht: 0, verwaist: 0, erinnert: 0, gesendet: 0, abosEntfernt: 0, fehler: 0 }
  const jetzt = Date.now()

  // --- VAPID-Schlüsselpaar beim ersten Lauf erzeugen ---------------------------------------
  let vapid = { publicKey: text(config.vapid_public), privateKey: text(config.vapid_private) }
  if (!vapid.publicKey || !vapid.privateKey) {
    const neu = webpush.generateVAPIDKeys()
    // „is null“: bei gleichzeitigen Läufen gewinnt genau einer
    await db.from('push_config').update({ vapid_public: neu.publicKey, vapid_private: neu.privateKey })
      .eq('id', true).is('vapid_public', null)
    const { data } = await db.from('push_config').select('vapid_public, vapid_private').eq('id', true).single()
    vapid = { publicKey: text(data?.vapid_public), privateKey: text(data?.vapid_private) }
  }

  try {
    // --- Metadaten lesen -------------------------------------------------------------------
    const medien: Medium[] = []
    for (let von = 0; ; von += SEITE) {
      const { data, error } = await db.from('lage_medien').select('id, org_id, data, deleted')
        .order('id').range(von, von + SEITE - 1)
      if (error) throw new Error(`lage_medien: ${error.message}`)
      if (!data.length) break
      medien.push(...(data as Medium[]))
      von += data.length - SEITE // falls der Server weniger Zeilen je Anfrage liefert
    }

    const dateienLoeschen = async (pfade: string[]) => {
      const weg = new Set<string>()
      for (let i = 0; i < pfade.length; i += 100) {
        const teil = pfade.slice(i, i + 100)
        const { error } = await db.storage.from(BUCKET).remove(teil)
        if (error) zahlen.fehler++
        else teil.forEach((p) => weg.add(p))
      }
      return weg
    }
    const merken = async (m: Medium, data: Daten, deleted: boolean) => {
      const { error } = await db.from('lage_medien').update({ data, deleted }).eq('id', m.id).eq('org_id', m.org_id)
      if (error) zahlen.fehler++
      else Object.assign(m, { data, deleted })
      return !error
    }
    const alsGeloescht = async (m: Medium) => {
      if (await merken(m, { ...m.data, pfad: '', geloeschtAm: new Date(jetzt).toISOString() }, true)) zahlen.geloescht++
    }

    // --- Fällige Fotos löschen (auch bereits in der App gelöschte mit noch vorhandener Datei) --
    const faellig = medien.filter((m) => (m.deleted ? text(m.data.pfad) !== '' : ende(m.data) <= jetzt + VORLAUF))
    const entfernt = await dateienLoeschen(faellig.map(eigenerPfad).filter((p): p is string => p !== null))
    for (const m of faellig) {
      const pfad = eigenerPfad(m)
      // ungültiger oder leerer Pfad: keine Datei anfassen, nur den Datensatz schließen
      if (pfad === null || entfernt.has(pfad)) await alsGeloescht(m)
    }

    // --- Sicherheitsnetz: jede Datei älter als 7 Tage, mit oder ohne Metadaten --------------
    const alte: string[] = []
    const durchsuchen = async (ordner: string, tiefe: number): Promise<void> => {
      for (let offset = 0; ; ) {
        const { data, error } = await db.storage.from(BUCKET).list(ordner, {
          limit: SEITE, offset, sortBy: { column: 'name', order: 'asc' },
        })
        if (error) throw new Error(`storage: ${error.message}`)
        if (!data.length) return
        offset += data.length
        for (const o of data) {
          const pfad = ordner ? `${ordner}/${o.name}` : o.name
          if (o.id === null) {
            if (tiefe < 5) await durchsuchen(pfad, tiefe + 1)
          } else if (Date.parse(o.created_at ?? '') <= jetzt - MAX_ALTER + VORLAUF) alte.push(pfad)
        }
      }
    }
    await durchsuchen('', 0)
    const alteWeg = await dateienLoeschen(alte)
    zahlen.verwaist = alteWeg.size
    for (const m of medien) {
      if (alteWeg.has(text(m.data.pfad))) await alsGeloescht(m)
    }

    // --- Erinnerungen ------------------------------------------------------------------------
    const lagen = new Map<string, Medium[]>()
    for (const m of medien) {
      const e = ende(m.data)
      if (m.deleted || m.data.erinnertAm || !text(m.data.lageId) || !(e > jetzt + VORLAUF && e <= jetzt + ERINNERN_BIS)) continue
      const schluessel = JSON.stringify([m.org_id, m.data.lageId])
      lagen.set(schluessel, [...(lagen.get(schluessel) ?? []), m])
    }

    for (const fotos of lagen.values()) {
      const orgId = fotos[0].org_id
      const lageId = text(fotos[0].data.lageId)
      // nur die Lage DERSELBEN Organisation
      const { data: lage } = await db.from('lagen').select('data').eq('id', lageId).eq('org_id', orgId).maybeSingle()
      const leiter = text((lage?.data as { einsatzleiter?: { userId?: unknown } } | undefined)?.einsatzleiter?.userId)
      const name = text((lage?.data as Daten | undefined)?.name).slice(0, 80) || 'ohne Namen'

      // Empfänger immer gegen die aktuelle Mitgliedschaft prüfen
      const { data: mitglieder, error } = await db.from('mitglieder').select('user_id, rolle, entzogen').eq('org_id', orgId)
      if (error) throw new Error(`mitglieder: ${error.message}`)
      const empfaenger = (mitglieder ?? [])
        .filter((u) => u.rolle === 'admin' ||
          ((u.rolle === 'teamleiter' || u.user_id === leiter) && !(u.entzogen ?? []).includes('modul.einsatzleitung')))
        .map((u) => u.user_id as string)
      if (!empfaenger.length) continue
      const { data: abos } = await db.from('push_abos').select('id, endpoint, p256dh, auth')
        .eq('org_id', orgId).in('user_id', empfaenger)

      const nachricht = JSON.stringify({
        titel: 'Fotos werden gelöscht',
        text: `Fotos der Lage ‚${name}‘ werden morgen gelöscht – bei Bedarf jetzt herunterladen`,
        url: `${APP_BASIS}einsatzleitung/${encodeURIComponent(lageId)}`,
        tag: `foto-loeschung-${lageId}`,
      })
      let erreicht = 0
      for (const abo of (abos ?? []) as Abo[]) {
        const status = await senden(abo, nachricht, vapid)
        if (status >= 200 && status < 300) {
          erreicht++
          await db.from('push_abos').update({ zuletzt_ok: new Date().toISOString() }).eq('id', abo.id)
        } else if (status === 404 || status === 410) {
          await db.from('push_abos').delete().eq('id', abo.id)
          zahlen.abosEntfernt++
        } else zahlen.fehler++
      }
      zahlen.gesendet += erreicht
      // Merker nur, wenn jemand erreicht wurde – sonst nächster Lauf noch einmal
      if (erreicht) {
        for (const m of fotos) {
          if (await merken(m, { ...m.data, erinnertAm: new Date(jetzt).toISOString() }, false)) zahlen.erinnert++
        }
      }
    }
  } catch (e) {
    console.error('lage-aufraeumen:', e instanceof Error ? e.message : 'unbekannter Fehler')
    return antwort(500, { abgebrochen: true, ...zahlen })
  }
  return antwort(200, zahlen)
})

/** HTTP-Status des Push-Dienstes, 0 bei Fehler. Keine Weiterleitungen (SSRF). */
async function senden(abo: Abo, nachricht: string, vapid: { publicKey: string; privateKey: string }): Promise<number> {
  if (!PUSH_DIENSTE.test(abo.endpoint)) return 410
  try {
    const anfrage = webpush.generateRequestDetails(
      { endpoint: abo.endpoint, keys: { p256dh: abo.p256dh, auth: abo.auth } },
      nachricht,
      { vapidDetails: { subject: VAPID_KONTAKT, ...vapid }, TTL: 12 * 3600, urgency: 'normal' },
    )
    const headers = new Headers(anfrage.headers as Record<string, string>)
    headers.delete('content-length') // setzt fetch selbst
    const res = await fetch(anfrage.endpoint, {
      method: anfrage.method,
      headers,
      body: new Uint8Array(anfrage.body as unknown as Uint8Array),
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    await res.body?.cancel()
    return res.status
  } catch {
    return 0
  }
}
