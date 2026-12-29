import { useState } from 'react'
import { Badge, Button, TextArea } from '../../components/ui'
import type { TagebuchArt } from '../../db/types'
import { fmtDatumZeit } from '../../lib/format'
import { tagebuchEintrag, useAkteur, useTagebuch } from './data'
import { Fehler } from './Fehler'
import { MAX_TEXT } from './logik'
import { useAktion, type BadgeFarbe } from './ui'

const ART: Record<TagebuchArt, { label: string; farbe: BadgeFarbe }> = {
  eintrag: { label: 'Eintrag', farbe: 'grau' },
  status: { label: 'Status (automatisch)', farbe: 'gruen' },
  auftrag: { label: 'Auftrag (automatisch)', farbe: 'gelb' },
  befund: { label: 'Befund', farbe: 'rot' },
  system: { label: 'System (automatisch)', farbe: 'grau' },
}

export function TagebuchReiter({ lageId, darfMelden }: { lageId: string; darfMelden: boolean }) {
  const eintraege = useTagebuch(lageId)
  const wer = useAkteur()
  const [text, setText] = useState('')
  const { fehler, laeuft, ausfuehren } = useAktion()
  return (
    <div className="flex flex-col gap-3">
      {darfMelden && (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await ausfuehren(() => tagebuchEintrag(lageId, text, wer))) setText('')
          }}
        >
          <TextArea label="Neuer Eintrag" rows={2} value={text} maxLength={MAX_TEXT} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" className="self-end" disabled={laeuft || !text.trim()}>
            Eintragen
          </Button>
          <Fehler text={fehler} />
        </form>
      )}
      <ol className="flex flex-col divide-y divide-linie" data-testid="tagebuch">
        {eintraege?.map((e) => (
          <li key={e.id} className="py-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
              <time className="font-bold tabular-nums text-anthrazit">{fmtDatumZeit(e.zeit)}</time>
              <Badge color={ART[e.art]?.farbe}>{ART[e.art]?.label}</Badge>
              <span className="break-words">{e.autor}</span>
            </div>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{e.text}</p>
          </li>
        ))}
      </ol>
    </div>
  )
}
