export function Fehler({ text }: { text?: string }) {
  if (!text) return null
  return (
    <p role="alert" className="rounded-md border border-rot-200 bg-fehler-bg px-3 py-2 text-sm font-semibold text-fehler">
      {text}
    </p>
  )
}
