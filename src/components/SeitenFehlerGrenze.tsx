import { Home, RefreshCw, TriangleAlert } from 'lucide-react'
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { einmaligNeuLaden, istChunkFehler } from './seitenLaden'
import { Button } from './ui'

interface Props {
  children: ReactNode
  /** Wechselt der Schlüssel (z. B. Pfad), wird der Fehlerzustand zurückgesetzt. */
  resetKey?: string
  /** ganze Seite (außerhalb des Layouts) statt Inhaltsbereich */
  vollbild?: boolean
}

interface State {
  fehler: unknown
  resetKey?: string
}

/**
 * Error Boundary für Seiten: statt einer weißen Seite eine verständliche Meldung mit „Neu laden“.
 * Bei Chunk-Ladefehlern (neue Version veröffentlicht / Funkloch) wird einmalig automatisch neu geladen.
 */
export class SeitenFehlerGrenze extends Component<Props, State> {
  state: State = { fehler: null, resetKey: this.props.resetKey }

  static getDerivedStateFromError(fehler: unknown): Partial<State> {
    return { fehler: fehler ?? new Error('Unbekannter Fehler') }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== state.resetKey) return { resetKey: props.resetKey, fehler: null }
    return null
  }

  componentDidCatch(fehler: unknown, info: ErrorInfo) {
    console.error('Seite konnte nicht angezeigt werden', fehler, info.componentStack)
    if (istChunkFehler(fehler)) einmaligNeuLaden()
  }

  render() {
    const { fehler } = this.state
    if (!fehler) return this.props.children
    const chunk = istChunkFehler(fehler)
    const inhalt = (
      <div role="alert" className="mx-auto flex max-w-lg flex-col items-center gap-3 rounded-lg border border-linie bg-white px-6 py-8 text-center">
        <TriangleAlert size={36} className="text-rot-700" />
        <h1 className="text-lg font-bold text-dunkel">{chunk ? 'Seite konnte nicht geladen werden' : 'Hier ist ein Fehler aufgetreten'}</h1>
        <p className="text-sm text-gray-600">
          {chunk
            ? 'Wahrscheinlich wurde inzwischen eine neue Version der App veröffentlicht oder die Verbindung ist abgebrochen. Bitte neu laden – gespeicherte Daten bleiben erhalten.'
            : 'Die Seite konnte nicht angezeigt werden. Bitte neu laden oder zur Startseite wechseln – gespeicherte Daten bleiben erhalten.'}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button icon={<RefreshCw size={18} />} onClick={() => window.location.reload()}>
            Neu laden
          </Button>
          <Button variant="secondary" icon={<Home size={18} />} onClick={() => window.location.assign(`${import.meta.env.BASE_URL}`)}>
            Zur Startseite
          </Button>
        </div>
        <details className="w-full text-left text-xs text-gray-500">
          <summary className="flex min-h-11 cursor-pointer items-center justify-center">Technische Details</summary>
          <pre className="whitespace-pre-wrap break-words">{fehler instanceof Error ? `${fehler.name}: ${fehler.message}` : String(fehler)}</pre>
        </details>
      </div>
    )
    return this.props.vollbild ? <div className="flex min-h-full items-center justify-center bg-flaeche p-4">{inhalt}</div> : inhalt
  }
}
