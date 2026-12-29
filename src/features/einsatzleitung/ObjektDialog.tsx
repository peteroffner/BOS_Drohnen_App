import { useState } from 'react'
import { Button, Modal, Segmented, TextArea, TextInput } from '../../components/ui'
import type { LageGeometrie, LageObjekt, LageObjektArt, LageSymbol } from '../../db/types'
import { objektSpeichern, useAkteur } from './data'
import { Fehler } from './Fehler'
import { fmtKoordinaten } from './koordinaten'
import { MAX_NAME, MAX_NOTIZ, OBJEKT_ART_LABEL } from './logik'
import { SymbolWahl } from './SymbolWahl'
import { useAktion } from './ui'

/** Name/Art eines neu gezeichneten Gebiets oder gesetzten Punkts */
export function ObjektDialog({
  lageId,
  geometrie,
  objekte,
  onGespeichert,
  onClose,
}: {
  lageId: string
  geometrie: LageGeometrie
  objekte: LageObjekt[]
  onGespeichert: (o: LageObjekt) => void
  onClose: () => void
}) {
  const wer = useAkteur()
  const arten: LageObjektArt[] = geometrie.typ === 'polygon' ? ['suchgebiet', 'sperrzone'] : ['poi', 'gefahr', 'startpunkt', 'befund']
  const [art, setArt] = useState(arten[0])
  const [name, setName] = useState('')
  const [notiz, setNotiz] = useState('')
  const [symbol, setSymbol] = useState<LageSymbol>()
  const { fehler, laeuft, ausfuehren } = useAktion()
  const nr = objekte.filter((o) => o.art === art).length
  const vorschlag = `${OBJEKT_ART_LABEL[art]} ${art === 'suchgebiet' && nr < 26 ? String.fromCharCode(65 + nr) : nr + 1}`

  return (
    <Modal
      open
      onClose={onClose}
      title={geometrie.typ === 'polygon' ? 'Gebiet speichern' : 'Markierung speichern'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Verwerfen
          </Button>
          <Button
            disabled={laeuft}
            onClick={() => void ausfuehren(async () => onGespeichert(await objektSpeichern({ lageId, art, name: name || vorschlag, geometrie, notiz, symbol }, wer)))}
          >
            Speichern
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {geometrie.typ === 'punkt' && <p className="text-sm tabular-nums">Koordinaten: {fmtKoordinaten(geometrie)}</p>}
        <Segmented label="Art" value={art} onChange={setArt} options={arten.map((a) => ({ value: a, label: OBJEKT_ART_LABEL[a] }))} />
        <TextInput label="Name" value={name} placeholder={vorschlag} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} />
        <TextArea label="Notiz (optional)" value={notiz} maxLength={MAX_NOTIZ} onChange={(e) => setNotiz(e.target.value)} />
        {geometrie.typ === 'punkt' && <SymbolWahl wert={symbol} art={art} onChange={setSymbol} />}
        <Fehler text={fehler} />
      </div>
    </Modal>
  )
}
