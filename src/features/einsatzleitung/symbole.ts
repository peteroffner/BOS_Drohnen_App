/**
 * Symbole der Punkt-Markierungen. Feste Liste: Der Schlüssel aus den (fremden) Daten dient nur zum
 * Nachschlagen, ins divIcon-HTML gelangen ausschließlich die Zeichenketten von hier.
 * SVG-Pfade aus lucide (ISC-Lizenz). Die Schlüssel prüft auch der Server (Migration …000020).
 */
import type { LageObjektArt, LageSymbol } from '../../db/types'

export const SYMBOLE: Readonly<Record<LageSymbol, { label: string; inhalt: string }>> = {
  poi: { label: 'Punkt', inhalt: '<circle cx="12" cy="12" r="1"/><circle cx="12" cy="12" r="10"/>' },
  person: { label: 'Vermisste Person', inhalt: '<circle cx="10" cy="7" r="4"/><path d="M10.3 15H7a4 4 0 0 0-4 4v2"/><circle cx="17" cy="17" r="3"/><path d="m21 21-1.9-1.9"/>' },
  fund: { label: 'Fund', inhalt: '<path d="m8 11 2 2 4-4"/><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>' },
  einsatzleitung: { label: 'Einsatzleitung', inhalt: '<path d="M3.5 21 14 3"/><path d="M20.5 21 10 3"/><path d="M15.5 21 12 15l-3.5 6"/><path d="M2 21h20"/>' },
  sammelplatz: { label: 'Sammelplatz', inhalt: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>' },
  bereitstellung: { label: 'Bereitstellung', inhalt: '<path d="M18 21V10a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v11"/><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 1.132-1.803l7.95-3.974a2 2 0 0 1 1.837 0l7.948 3.974A2 2 0 0 1 22 8z"/><path d="M6 13h12"/><path d="M6 17h12"/>' },
  fahrzeug: { label: 'Fahrzeug', inhalt: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>' },
  hubschrauber: { label: 'Hubschrauber', inhalt: '<path d="M11 17v4"/><path d="M14 3v8a2 2 0 0 0 2 2h5.865"/><path d="M17 17v4"/><path d="M18 17a4 4 0 0 0 4-4 8 6 0 0 0-8-6 6 5 0 0 0-6 5v3a2 2 0 0 0 2 2z"/><path d="M2 10v5"/><path d="M6 3h16"/><path d="M7 21h14"/><path d="M8 13H2"/>' },
  wasser: { label: 'Wasser', inhalt: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>' },
  brand: { label: 'Brand', inhalt: '<path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/>' },
  gefahr: { label: 'Gefahr', inhalt: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>' },
  sperre: { label: 'Sperre', inhalt: '<circle cx="12" cy="12" r="10"/><path d="M4.929 4.929 19.07 19.071"/>' },
  funk: { label: 'Funk', inhalt: '<path d="M4.9 16.1C1 12.2 1 5.8 4.9 1.9"/><path d="M7.8 4.7a6.14 6.14 0 0 0-.8 7.5"/><circle cx="12" cy="9" r="2"/><path d="M16.2 4.8c2 2 2.26 5.11.8 7.47"/><path d="M19.1 1.9a9.96 9.96 0 0 1 0 14.1"/><path d="M9.5 18h5"/><path d="m8 22 4-11 4 11"/>' },
  kamera: { label: 'Kamera', inhalt: '<path d="M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"/><circle cx="12" cy="13" r="3"/>' },
  info: { label: 'Info', inhalt: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>' },
  startpunkt: { label: 'Startpunkt', inhalt: '<path d="M7 5v14M17 5v14M7 12h10"/>' },
}

export const SYMBOL_SCHLUESSEL = Object.keys(SYMBOLE) as LageSymbol[]

export function istSymbol(wert: unknown): wert is LageSymbol {
  return typeof wert === 'string' && Object.hasOwn(SYMBOLE, wert)
}

/** Symbol je Art für Markierungen ohne eigene Wahl */
export const ART_SYMBOL: Readonly<Record<LageObjektArt, string>> = {
  poi: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9"/>',
  gefahr: '<path d="M12 4 2 20h20z"/><path d="M12 10v4M12 17v.5"/>',
  startpunkt: '<path d="M7 5v14M17 5v14M7 12h10"/>',
  befund: '<path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/>',
  sperrzone: '<circle cx="12" cy="12" r="8"/><path d="M6 6l12 12"/>',
  suchgebiet: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
}

/** SVG-Inhalt: gewähltes Symbol, sonst (auch bei unbekanntem Schlüssel) das der Art */
export function symbolInhalt(symbol: unknown, art: LageObjektArt): string {
  if (istSymbol(symbol)) return SYMBOLE[symbol].inhalt
  return Object.hasOwn(ART_SYMBOL, art) ? ART_SYMBOL[art] : ART_SYMBOL.poi
}
