/**
 * Sicherheits-Hilfen (Client-Härtung): URL-Prüfung für Benutzerdaten und Passwort-Regeln.
 */

/** Nur Rasterbilder als Base64-Data-URL (kein SVG, kein HTML, kein javascript:). */
const BILD_DATA_URL = /^data:image\/(png|jpe?g|gif|webp|bmp);base64,[A-Za-z0-9+/]+=*$/i
const ANHANG_DATA_URL = /^data:(image\/(png|jpe?g|gif|webp|bmp)|application\/pdf);base64,[A-Za-z0-9+/]+=*$/i

/** Liefert die URL nur zurück, wenn sie ein sicheres eingebettetes Rasterbild ist – sonst undefined. */
export function sichereBildUrl(url: string | null | undefined): string | undefined {
  if (typeof url !== 'string' || url.length > 12_000_000) return undefined
  return BILD_DATA_URL.test(url) ? url : undefined
}

/** Wie sichereBildUrl, zusätzlich PDF (für Nachweis-Anhänge zum Herunterladen). */
export function sichereAnhangUrl(url: string | null | undefined): string | undefined {
  if (typeof url !== 'string' || url.length > 12_000_000) return undefined
  return ANHANG_DATA_URL.test(url) ? url : undefined
}

/** Nur http(s)-Links zulassen (z. B. falls Links aus Daten stammen). */
export function sichereHttpUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined
  } catch {
    return undefined
  }
}

/** Schlüssel, die nie in importierten Daten vorkommen dürfen (Prototype Pollution). */
export const GEFAEHRLICHE_SCHLUESSEL = ['__proto__', 'constructor', 'prototype'] as const

/** Durchsucht beliebige JSON-Daten nach gefährlichen Schlüsseln und zu großer Tiefe/Knotenzahl. Gibt Fehlertext oder null. */
export function pruefeJsonSicherheit(wert: unknown, maxTiefe = 40, maxKnoten = 2_000_000): string | null {
  let knoten = 0
  const stapel: [unknown, number][] = [[wert, 0]]
  while (stapel.length) {
    const [w, tiefe] = stapel.pop()!
    if (++knoten > maxKnoten) return 'Die Datei enthält zu viele Elemente.'
    if (!w || typeof w !== 'object') continue
    if (tiefe > maxTiefe) return 'Die Datei ist zu tief verschachtelt.'
    if (Array.isArray(w)) {
      for (const x of w) stapel.push([x, tiefe + 1])
      continue
    }
    for (const k of Object.keys(w)) {
      if ((GEFAEHRLICHE_SCHLUESSEL as readonly string[]).includes(k)) return `Die Datei enthält den unzulässigen Schlüssel „${k}“.`
      stapel.push([(w as Record<string, unknown>)[k], tiefe + 1])
    }
  }
  return null
}
