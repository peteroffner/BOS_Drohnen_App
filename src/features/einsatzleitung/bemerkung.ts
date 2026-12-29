/**
 * Formatierbare Bemerkung: kleines Markdown-Subset als Klartext. Es wird nie HTML erzeugt –
 * der Parser liefert einen Baum, den Formatiert.tsx als React-Elemente darstellt.
 *   **fett**  *kursiv*  __unterstrichen__  # / ## Überschrift  - Liste  1. Liste  --- Linie
 * Reine Funktionen.
 */

export type Marke = '**' | '*' | '__'
export type Inline = string | { marke: Marke; kinder: Inline[] }
export type Block =
  | { typ: 'absatz'; zeilen: Inline[][] }
  | { typ: 'titel'; ebene: 1 | 2; inhalt: Inline[] }
  | { typ: 'liste'; punkte: Inline[][] }
  | { typ: 'nummern'; punkte: { nr: number; inhalt: Inline[] }[] }
  | { typ: 'linie' }
  | { typ: 'leer' }

// ------------------------------------------------------------------ Lesen

const WORT = /[\p{L}\p{N}]/u

/** Eine Zeile in einem Durchlauf; höchstens eine offene Marke je Art (Tiefe ≤ 3) */
export function inlineParsen(zeile: string): Inline[] {
  const wurzel: Inline[] = []
  const offen: { marke: Marke; kinder: Inline[] }[] = []
  const ziel = () => (offen.length ? offen[offen.length - 1].kinder : wurzel)
  let puffer = ''
  const leeren = () => {
    if (puffer) ziel().push(puffer)
    puffer = ''
  }

  const marke = (m: Marke, kannOeffnen: boolean, kannSchliessen: boolean) => {
    const i = offen.findIndex((o) => o.marke === m)
    if (i >= 0 && kannSchliessen) {
      leeren()
      // dazwischen offen gebliebene Marken bleiben Text
      const rest = offen.splice(i + 1)
      const f = offen.pop()!
      for (const r of rest) {
        f.kinder.push(r.marke)
        for (const k of r.kinder) f.kinder.push(k)
      }
      if (f.kinder.length) ziel().push(f)
      else puffer += m + m
    } else if (i < 0 && kannOeffnen) {
      leeren()
      offen.push({ marke: m, kinder: [] })
    } else puffer += m
  }

  let i = 0
  while (i < zeile.length) {
    const z = zeile[i]
    if (z !== '*' && z !== '_') {
      puffer += z
      i++
      continue
    }
    let j = i
    while (zeile[j] === z) j++
    const n = j - i
    const davor = zeile[i - 1] ?? ' '
    const danach = zeile[j] ?? ' '
    const links = !/\s/.test(danach)
    const rechts = !/\s/.test(davor)
    i = j
    if (n > 3 || (z === '_' && n !== 2)) {
      puffer += z.repeat(n)
      continue
    }
    // Kursiv und Unterstrichen nur an Wortgrenzen („a*b“, „datei__name“ bleiben Text)
    const kursivAuf = links && !WORT.test(davor)
    const kursivZu = rechts && !WORT.test(danach)
    if (z === '_') marke('__', kursivAuf, kursivZu)
    else {
      const fett = () => marke('**', links, rechts)
      const kursiv = () => marke('*', kursivAuf, kursivZu)
      if (n === 1) kursiv()
      else if (n === 2) fett()
      else if (offen[offen.length - 1]?.marke === '*') {
        // die innerste offene Marke zuerst schließen
        kursiv()
        fett()
      } else {
        fett()
        kursiv()
      }
    }
  }
  leeren()
  // nicht geschlossene Marken sind gewöhnlicher Text
  for (const o of offen) {
    wurzel.push(o.marke)
    for (const k of o.kinder) wurzel.push(k)
  }
  return wurzel
}

export function bemerkungParsen(text: string): Block[] {
  const bloecke: Block[] = []
  for (const zeile of text.replace(/\r\n?/g, '\n').split('\n')) {
    const letzter = bloecke[bloecke.length - 1]
    let m: RegExpExecArray | null
    if (!zeile.trim()) bloecke.push({ typ: 'leer' })
    else if (/^-{3,}\s*$/.test(zeile)) bloecke.push({ typ: 'linie' })
    else if ((m = /^(##?) +(.*)$/.exec(zeile))) bloecke.push({ typ: 'titel', ebene: m[1].length as 1 | 2, inhalt: inlineParsen(m[2]) })
    else if ((m = /^- +(.*)$/.exec(zeile))) {
      if (letzter?.typ === 'liste') letzter.punkte.push(inlineParsen(m[1]))
      else bloecke.push({ typ: 'liste', punkte: [inlineParsen(m[1])] })
    } else if ((m = /^(\d{1,6})\. +(.*)$/.exec(zeile))) {
      // Nummer bleibt wie getippt („29. Dezember“ wird nicht zu „1.“)
      const punkt = { nr: Number(m[1]), inhalt: inlineParsen(m[2]) }
      if (letzter?.typ === 'nummern') letzter.punkte.push(punkt)
      else bloecke.push({ typ: 'nummern', punkte: [punkt] })
    } else if (letzter?.typ === 'absatz') letzter.zeilen.push(inlineParsen(zeile))
    else bloecke.push({ typ: 'absatz', zeilen: [inlineParsen(zeile)] })
  }
  return bloecke
}

// ------------------------------------------------------------------ Bearbeiten (Werkzeugleiste)

export interface Auswahl {
  text: string
  start: number
  ende: number
}

const sterne = (s: string, amEnde: boolean) => (amEnde ? /\**$/ : /^\**/).exec(s)![0].length

/** Liegen um `innen` bereits diese Marken? (bei * zählt die Länge der Sternfolge) */
function umgeben(davor: string, danach: string, marke: Marke): boolean {
  if (marke === '__') return davor.endsWith('__') && danach.startsWith('__')
  const n = Math.min(sterne(davor, true), sterne(danach, false))
  return marke === '**' ? n >= 2 : n % 2 === 1
}

/** Marke um die Auswahl setzen bzw. wieder entfernen; über mehrere Zeilen je Zeile */
export function umschliessen({ text, start, ende }: Auswahl, marke: Marke): Auswahl {
  const l = marke.length
  if (start === ende) return { text: text.slice(0, start) + marke + marke + text.slice(ende), start: start + l, ende: start + l }
  // Leerzeichen am Rand gehören nicht in die Marken
  while (start < ende && /\s/.test(text[start])) start++
  while (ende > start && /\s/.test(text[ende - 1])) ende--
  if (start === ende) return { text, start, ende }
  const innen = text.slice(start, ende)
  if (!innen.includes('\n')) {
    if (umgeben(text.slice(0, start), text.slice(ende), marke))
      return { text: text.slice(0, start - l) + innen + text.slice(ende + l), start: start - l, ende: ende - l }
    const n = sterne(innen, false)
    const drin = innen.length > 2 * l && (marke === '__' ? innen.startsWith('__') && innen.endsWith('__') : umgeben(innen.slice(0, n), innen.slice(innen.length - sterne(innen, true)), marke))
    if (drin) return { text: text.slice(0, start) + innen.slice(l, -l) + text.slice(ende), start, ende: ende - 2 * l }
    return { text: text.slice(0, start) + marke + innen + marke + text.slice(ende), start: start + l, ende: ende + l }
  }
  const neu = innen
    .split('\n')
    .map((z) => {
      const [, vorne, kern, hinten] = /^(\s*(?:(?:#{1,2}|-|\d+\.) +)?)([\s\S]*?)(\s*)$/.exec(z)!
      return kern ? vorne + marke + kern + marke + hinten : z
    })
    .join('\n')
  return { text: text.slice(0, start) + neu + text.slice(ende), start, ende: start + neu.length }
}

export type ZeilenArt = 'titel' | 'liste' | 'nummern'
const PRAEFIX = /^(?:#{1,2}|-|\d{1,6}\.) +/
const HAT: Record<ZeilenArt, RegExp> = { titel: /^#{1,2} +/, liste: /^- +/, nummern: /^\d{1,6}\. +/ }

/** Zeilen der Auswahl als Überschrift/Liste kennzeichnen (nochmal = entfernen) */
export function zeilenFormat({ text, start, ende }: Auswahl, art: ZeilenArt): Auswahl {
  const von = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1
  // eine Auswahl bis zum Zeilenanfang nimmt die folgende Zeile nicht mit
  const letzte = ende > start && text[ende - 1] === '\n' ? ende - 1 : ende
  const nach = text.indexOf('\n', letzte)
  const bis = nach < 0 ? text.length : nach
  const zeilen = text.slice(von, bis).split('\n')
  const inhalt = zeilen.filter((z) => z.trim())
  const weg = inhalt.length > 0 && inhalt.every((z) => HAT[art].test(z))
  let nr = 0
  const neu = zeilen
    .map((z) => {
      if (!z.trim() && zeilen.length > 1) return z
      const rein = z.replace(PRAEFIX, '')
      if (weg) return rein
      return (art === 'titel' ? '## ' : art === 'liste' ? '- ' : `${++nr}. `) + rein
    })
    .join('\n')
  const ergebnis = text.slice(0, von) + neu + text.slice(bis)
  if (start !== ende) return { text: ergebnis, start: von, ende: von + neu.length }
  const cursor = Math.max(von, start + neu.length - (bis - von))
  return { text: ergebnis, start: cursor, ende: cursor }
}

/** Trennlinie als eigene Zeile nach der Zeile des Cursors */
export function trennlinie({ text, ende }: Auswahl): Auswahl {
  const nach = text.indexOf('\n', ende)
  const bis = nach < 0 ? text.length : nach
  const davor = text.slice(0, bis)
  const einschub = `${davor && !davor.endsWith('\n') ? '\n' : ''}---\n`
  const rest = text.slice(bis).replace(/^\n/, '')
  const cursor = bis + einschub.length
  return { text: davor + einschub + rest, start: cursor, ende: cursor }
}
