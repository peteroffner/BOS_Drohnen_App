/** Darstellung der formatierten Bemerkung – ausschließlich React-Elemente, nie HTML aus dem Text */
import { Fragment, useMemo, type ReactNode } from 'react'
import { bemerkungParsen, type Block, type Inline } from './bemerkung'

function inline(teile: Inline[]): ReactNode {
  return teile.map((t, i) => {
    if (typeof t === 'string') return <Fragment key={i}>{t}</Fragment>
    const Tag = t.marke === '**' ? 'strong' : t.marke === '*' ? 'em' : 'u'
    return <Tag key={i}>{inline(t.kinder)}</Tag>
  })
}

function block(b: Block, i: number): ReactNode {
  switch (b.typ) {
    case 'titel': {
      const Tag = b.ebene === 1 ? 'h3' : 'h4'
      return (
        <Tag key={i} className={b.ebene === 1 ? 'mt-1 text-lg font-bold' : 'mt-1 text-base font-bold'}>
          {inline(b.inhalt)}
        </Tag>
      )
    }
    case 'liste':
      return (
        <ul key={i} className="list-disc pl-5">
          {b.punkte.map((p, k) => (
            <li key={k}>{inline(p)}</li>
          ))}
        </ul>
      )
    case 'nummern':
      return (
        <ol key={i} className="list-decimal pl-7">
          {b.punkte.map((p, k) => (
            <li key={k} value={p.nr}>
              {inline(p.inhalt)}
            </li>
          ))}
        </ol>
      )
    case 'linie':
      return <hr key={i} className="my-2 border-linie" />
    case 'leer':
      return <div key={i} className="h-3" />
    case 'absatz':
      return (
        <p key={i} className="whitespace-pre-wrap">
          {b.zeilen.map((z, k) => (
            <Fragment key={k}>
              {k > 0 && <br />}
              {inline(z)}
            </Fragment>
          ))}
        </p>
      )
  }
}

export function Formatiert({ text }: { text: string }) {
  const bloecke = useMemo(() => bemerkungParsen(text), [text])
  return <div className="break-words text-sm">{bloecke.map(block)}</div>
}
