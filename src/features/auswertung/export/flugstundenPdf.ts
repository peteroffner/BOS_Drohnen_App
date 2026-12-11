import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces'
import { formatStunden } from '../../../lib/calc'
import { fmtDatum, fmtZeit, pilotName } from '../../../lib/format'
import type { PilotNachweis, QualiZeile } from '../flugstunden'
import { ART_LABEL } from './flugbuchZeilen'
import { fusszeile, LINIEN_LAYOUT, PDF_FARBE, PDF_STILE } from './pdf'

const AMPEL_TEXT = { gruen: 'einsatzbereit', gelb: 'eingeschränkt', rot: 'nicht freigegeben' } as const
const QUALI_STATUS: Record<QualiZeile['status'], string> = { gueltig: 'gültig', bald: 'läuft bald ab', abgelaufen: 'abgelaufen', unbefristet: 'unbefristet' }

const th = (t: string): TableCell => ({ text: t, style: 'th' })
const fluegeText = (n: number) => (n === 1 ? '1 Flug' : `${n} Flüge`)
const summeText = (s: { fluege: number; minuten: number }) => `${formatStunden(s.minuten)} (${fluegeText(s.fluege)})`

function freigabeText(n: PilotNachweis): string {
  const f = n.pilot.freigabe
  if (!f.erteilt) return 'nicht erteilt'
  return ['erteilt', f.erteiltAm ? `am ${fmtDatum(f.erteiltAm)}` : '', f.erteiltVon ? `von ${f.erteiltVon}` : '', f.gueltigBis ? `– gültig bis ${fmtDatum(f.gueltigBis)}` : '– unbefristet']
    .filter(Boolean)
    .join(' ')
}

function abschnitt(n: PilotNachweis, org: { name: string }, zeitraum: string, erster: boolean): Content[] {
  const p = n.pilot
  const kopf: Content = {
    columns: [
      { stack: [{ text: 'Flugstundennachweis', style: 'titel' }, { text: org.name, fontSize: 11, bold: true }] },
      { stack: [{ text: `Zeitraum: ${zeitraum}`, bold: true }], alignment: 'right', width: 'auto' },
    ],
    margin: [0, 0, 0, 8],
    ...(erster ? {} : { pageBreak: 'before' as const }),
  }

  const stamm: Content = {
    table: {
      widths: [110, '*'],
      body: [
        [{ text: 'Pilot', style: 'label' }, { text: `${p.vorname} ${p.nachname}`, bold: true, fontSize: 10 }],
        [{ text: 'Dienstgrad', style: 'label' }, p.dienstgrad || '–'],
        ...(p.feuerwehr ? [[{ text: 'Feuerwehr', style: 'label' }, p.feuerwehr] as TableCell[]] : []),
        [{ text: 'Freigabe Einsatzpilot', style: 'label' }, freigabeText(n)],
        [
          { text: 'Status (heute)', style: 'label' },
          { stack: [{ text: AMPEL_TEXT[n.ampel], bold: true, color: n.ampel === 'gruen' ? undefined : PDF_FARBE.rot }, ...(n.gruende.length ? [{ text: n.gruende.join(' · '), style: 'klein' }] : [])] },
        ],
      ],
    },
    layout: LINIEN_LAYOUT,
  }

  const qualis: Content = n.qualifikationen.length
    ? {
        table: {
          headerRows: 1,
          widths: ['*', 90, 60, 60, 60],
          body: [
            [th('Qualifikation'), th('Nummer'), th('erworben'), th('gültig bis'), th('Status')],
            ...n.qualifikationen.map((q): TableCell[] => [
              q.bezeichnung,
              q.nummer || '–',
              q.erworbenAm ? fmtDatum(q.erworbenAm) : '–',
              q.gueltigBis ? fmtDatum(q.gueltigBis) : 'unbefristet',
              { text: QUALI_STATUS[q.status], bold: q.status === 'abgelaufen', color: q.status === 'abgelaufen' ? PDF_FARBE.rot : undefined },
            ]),
          ],
        },
        layout: LINIEN_LAYOUT,
      }
    : { text: 'Keine Qualifikationen erfasst.', italics: true }

  const fluege: Content = n.fluege.length
    ? {
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: [16, 46, 62, 36, 110, '*', 56],
          body: [
            [th('#'), th('Datum'), th('Start – Landung'), th('Dauer'), th('Gerät'), th('Ort'), th('Art')],
            ...n.fluege.map((f, i): TableCell[] => [
              { text: String(i + 1), alignment: 'right' },
              fmtDatum(f.start),
              `${fmtZeit(f.start)} – ${fmtZeit(f.landung)}`,
              { text: formatStunden(f.minuten), alignment: 'right' },
              f.geraet,
              {
                stack: [
                  f.ort || '–',
                  ...(f.bezeichnung ? [{ text: f.bezeichnung, style: 'klein', color: PDF_FARBE.grau }] : []),
                  ...(f.geteilt ? [{ text: `Pilotwechsel: Anteil an Flug von ${formatStunden(f.gesamtMinuten)}`, style: 'klein', color: PDF_FARBE.grau }] : []),
                ],
              },
              f.art === 'einsatz' ? 'Einsatz' : ART_LABEL[f.art],
            ]),
          ],
        },
        layout: LINIEN_LAYOUT,
        fontSize: 7.5,
      }
    : { text: 'Im gewählten Zeitraum sind keine Flüge erfasst.', italics: true }

  const summen: Content = {
    table: {
      widths: ['*', 110],
      body: [
        [{ text: 'Flugzeit im Zeitraum gesamt', bold: true }, { text: summeText(n.summe), bold: true, alignment: 'right' }],
        ['davon Einsatz', { text: summeText(n.einsatz), alignment: 'right' }],
        ['davon Ausbildung/Training (inkl. Checkflüge)', { text: summeText(n.training), alignment: 'right' }],
        [
          { stack: ['Vorerfasste Flugstunden (vor Einführung der App)', { text: 'nicht im Zeitraum enthalten, separat ausgewiesen', style: 'klein', color: PDF_FARBE.grau }] },
          { text: n.vorerfasst.minuten || n.vorerfasst.fluege ? summeText(n.vorerfasst) : '–', alignment: 'right' },
        ],
        [
          { stack: ['Laufende Gesamtsumme (alle App-Flüge + vorerfasst)', { text: 'unabhängig vom Zeitraum, Stand heute', style: 'klein', color: PDF_FARBE.grau }] },
          { text: summeText(n.gesamtLaufend), alignment: 'right' },
        ],
      ],
    },
    layout: LINIEN_LAYOUT,
  }

  const unterschrift: Content = {
    unbreakable: true,
    margin: [0, 28, 0, 0],
    columns: [
      { stack: [{ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 200, y2: 0, lineWidth: 0.5 }] }, { text: 'Ort, Datum', style: 'klein', margin: [0, 2, 0, 0] }] },
      { stack: [{ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 220, y2: 0, lineWidth: 0.5 }] }, { text: 'Bestätigt (Kommandant)', style: 'klein', margin: [0, 2, 0, 0] }] },
    ],
  }

  return [
    kopf,
    stamm,
    { text: 'Qualifikationen', style: 'h2' },
    qualis,
    { text: `Flüge im Zeitraum (${fluegeText(n.fluege.length)})`, style: 'h2' },
    fluege,
    { text: 'Summen', style: 'h2' },
    summen,
    { text: 'Maßgeblich ist der Pilot am Steuer (Steuerer). Stunden werden aus Start- und Landezeit der Flüge berechnet; bei einem Pilotwechsel im Flug zählt die Flugzeit anteilig, der Flug für jeden beteiligten Piloten.', style: 'klein', color: PDF_FARBE.grau, margin: [0, 4, 0, 0] },
    unterschrift,
  ]
}

/** Dokumentdefinition „Flugstundennachweis“ (A4 hoch), je Pilot ein Abschnitt mit Seitenumbruch. */
export function flugstundenPdfDoc(nachweise: PilotNachweis[], org: { name: string }, zeitraum: string, erstellt = new Date()): TDocumentDefinitions {
  const inhalt: Content[] = nachweise.length
    ? nachweise.flatMap((n, i) => abschnitt(n, org, zeitraum, i === 0))
    : [{ text: 'Flugstundennachweis', style: 'titel' }, { text: 'Keine Piloten für den Nachweis vorhanden.', italics: true }]
  const titel = nachweise.length === 1 ? `Flugstundennachweis ${pilotName(nachweise[0].pilot)} ${zeitraum}` : `Flugstundennachweis ${org.name} ${zeitraum}`
  return {
    pageSize: 'A4',
    pageMargins: [40, 36, 40, 40],
    info: { title: titel, creator: 'BOS Drohnen-App' },
    defaultStyle: { font: 'Roboto', fontSize: 8.5, color: PDF_FARBE.anthrazit },
    styles: PDF_STILE,
    footer: fusszeile(erstellt),
    content: inhalt,
  }
}
