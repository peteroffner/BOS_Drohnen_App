import { Eraser } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Button } from '../../../components/ui'

type Punkt = { x: number; y: number }
/** Ein Strich in CSS-Pixeln relativ zur Feldgröße beim Zeichnen */
type Strich = Punkt[]

const LINIE_PX = 2.5

/**
 * Unterschriftenfeld (Pointer Events: Finger, Stift, Maus).
 * Liefert nach jedem Strich ein PNG als dataUrl (bzw. undefined, wenn leer).
 *
 * Robustheit:
 * - Canvas-Puffer folgt der CSS-Größe × devicePixelRatio (ResizeObserver, auch nach Drehen /
 *   Layout-Änderungen); vorhandene Striche werden dabei neu gezeichnet (früher: Puffer nur
 *   beim Einblenden gesetzt → nach Größenänderung wurde ein Teil des Felds nicht mehr bemalt).
 * - touch-action: none + preventDefault (pointerdown, touchstart/-move, nicht passiv) →
 *   Seite/Modal scrollt beim Zeichnen nicht.
 * - nur ein Zeiger gleichzeitig (Handballen / zweiter Finger stört nicht), setPointerCapture.
 * - Koordinaten über getBoundingClientRect (stimmt auch in scrollbaren Containern/Modals).
 * - einzelner Tipp ergibt einen Punkt.
 */
export function UnterschriftFeld({
  wert,
  onChange,
  disabled,
  label = 'Unterschrift',
}: {
  wert?: string
  onChange: (dataUrl: string | undefined) => void
  disabled?: boolean
  /** Barrierefreier Name des Feldes, z. B. „Unterschrift Pilot Max Muster“ */
  label?: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const striche = useRef<Strich[]>([])
  const aktiv = useRef<{ id: number; strich: Strich } | null>(null)
  /** gespeichertes Bild (beim Einblenden) als Hintergrund */
  const hintergrund = useRef<HTMLImageElement | null>(null)
  /** Größe (CSS-px), in der die Striche erfasst wurden */
  const basis = useRef<{ w: number; h: number } | null>(null)
  const [leer, setLeer] = useState(!wert)
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })

  const farbe = () => getComputedStyle(document.documentElement).getPropertyValue('--color-dunkel').trim() || '#101010'

  /**
   * Maßstab Strich-Koordinaten → aktuelle CSS-Größe: nie größer als bei der Erfassung,
   * und so, dass alle Striche sichtbar bleiben (z. B. quer unterschrieben, dann hochkant gedreht).
   */
  const skala = () => {
    const c = canvas.current
    if (!c || !c.clientWidth || !c.clientHeight) return 1
    const w = c.clientWidth
    const h = c.clientHeight
    const b = basis.current ?? { w, h }
    let mx = 0
    let my = 0
    for (const st of striche.current)
      for (const p of st) {
        if (p.x > mx) mx = p.x
        if (p.y > my) my = p.y
      }
    return Math.min(w / b.w, h / b.h, mx ? w / (mx + 2) : Infinity, my ? h / (my + 2) : Infinity) || 1
  }

  /** Alles neu zeichnen (Hintergrundbild + Striche, skaliert auf aktuelle Größe) */
  const neuZeichnen = () => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const dpr = c.width / Math.max(1, c.clientWidth)
    const w = c.clientWidth
    const h = c.clientHeight
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const img = hintergrund.current
    if (img && img.naturalWidth) {
      // „contain“, damit das Seitenverhältnis erhalten bleibt
      const s = Math.min(w / img.naturalWidth, h / img.naturalHeight)
      ctx.drawImage(img, (w - img.naturalWidth * s) / 2, (h - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s)
    }
    const s = skala()
    ctx.strokeStyle = farbe()
    ctx.fillStyle = ctx.strokeStyle
    ctx.lineWidth = LINIE_PX
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const st of striche.current) zeichneStrich(ctx, st, s)
  }

  /** Puffergröße an CSS-Größe × dpr anpassen */
  const groesseAnpassen = () => {
    const c = canvas.current
    if (!c) return
    const w = c.clientWidth
    const h = c.clientHeight
    if (!w || !h) return // unsichtbar (z. B. eingeklappt) → später
    const dpr = window.devicePixelRatio || 1
    const pw = Math.round(w * dpr)
    const ph = Math.round(h * dpr)
    if (c.width !== pw || c.height !== ph) {
      c.width = pw
      c.height = ph
    }
    if (!basis.current) basis.current = { w, h }
    neuZeichnen()
  }

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    // gespeicherte Unterschrift als Hintergrund laden
    if (wert) {
      const img = new Image()
      img.onload = () => neuZeichnen()
      img.src = wert
      hintergrund.current = img
    }
    groesseAnpassen()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => groesseAnpassen()) : undefined
    ro?.observe(c)
    // dpr ändert sich z. B. beim Verschieben auf einen anderen Bildschirm oder Browser-Zoom
    const onResize = () => groesseAnpassen()
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    // iOS Safari: Scrollen beim Zeichnen zusätzlich über nicht-passive Touch-Listener unterbinden
    const stop = (ev: TouchEvent) => {
      if (!c.dataset.gesperrt && ev.cancelable) ev.preventDefault()
    }
    c.addEventListener('touchstart', stop, { passive: false })
    c.addEventListener('touchmove', stop, { passive: false })
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
      c.removeEventListener('touchstart', stop)
      c.removeEventListener('touchmove', stop)
    }
    // nur beim Einblenden – spätere Änderungen von `wert` stammen aus diesem Feld selbst
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /** Punkt in CSS-Pixeln, umgerechnet in die Basis-Größe der Striche */
  const punkt = (e: { clientX: number; clientY: number }): Punkt => {
    const c = canvas.current!
    const r = c.getBoundingClientRect()
    // Skalierung CSS-Größe ↔ Layout-Größe (z. B. bei transform: scale in Modals)
    const sx = r.width ? c.clientWidth / r.width : 1
    const sy = r.height ? c.clientHeight / r.height : 1
    const x = (e.clientX - r.left) * sx
    const y = (e.clientY - r.top) * sy
    const s = skala()
    // innerhalb des Feldes halten (Pointer-Capture liefert auch Punkte außerhalb)
    const cx = Math.min(Math.max(x, 1), c.clientWidth - 3)
    const cy = Math.min(Math.max(y, 1), c.clientHeight - 3)
    return { x: cx / s, y: cy / s }
  }

  const ctxStrich = () => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return undefined
    const dpr = c.width / Math.max(1, c.clientWidth)
    const s = skala()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.strokeStyle = farbe()
    ctx.fillStyle = ctx.strokeStyle
    ctx.lineWidth = LINIE_PX
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    return { ctx, s }
  }

  const onDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (disabled) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // zweiter Finger / Handballen ignorieren; ein neuer primärer Zeiger beendet einen hängengebliebenen Strich
    if (aktiv.current && !e.isPrimary) return
    e.preventDefault()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* z. B. synthetische Events ohne aktiven Zeiger */
    }
    if (!basis.current) groesseAnpassen()
    const p = punkt(e)
    const strich: Strich = [p]
    aktiv.current = { id: e.pointerId, strich }
    striche.current.push(strich)
    const z = ctxStrich()
    if (z) zeichneStrich(z.ctx, [p], z.s)
  }

  const onMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const a = aktiv.current
    if (!a || a.id !== e.pointerId) return
    e.preventDefault()
    const z = ctxStrich()
    if (!z) return
    const events = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : []
    for (const ev of events.length ? events : [e]) {
      const p = punkt(ev)
      const letzter = a.strich[a.strich.length - 1]
      a.strich.push(p)
      z.ctx.beginPath()
      z.ctx.moveTo(letzter.x * z.s, letzter.y * z.s)
      z.ctx.lineTo(p.x * z.s, p.y * z.s)
      z.ctx.stroke()
    }
  }

  const onEnde = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const a = aktiv.current
    if (!a || a.id !== e.pointerId) return
    aktiv.current = null
    speichern()
  }

  const speichern = () => {
    const c = canvas.current
    if (!c) return
    setLeer(false)
    onChangeRef.current(c.toDataURL('image/png'))
  }

  const loeschen = () => {
    striche.current = []
    aktiv.current = null
    hintergrund.current = null
    basis.current = null
    groesseAnpassen()
    setLeer(true)
    onChange(undefined)
  }

  return (
    <div>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        data-testid="unterschrift"
        data-gesperrt={disabled ? '1' : undefined}
        className="block h-40 w-full touch-none select-none rounded-md border-2 border-dashed border-gray-400 bg-white"
        style={{ cursor: disabled ? 'not-allowed' : 'crosshair', touchAction: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onEnde}
        onPointerCancel={onEnde}
        onLostPointerCapture={onEnde}
        onContextMenu={(e) => e.preventDefault()}
      />
      {!disabled && (
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-xs text-gray-600">Mit Finger, Stift oder Maus unterschreiben</span>
          <Button variant="secondary" icon={<Eraser size={18} />} onClick={loeschen} disabled={leer && !wert}>
            Löschen
          </Button>
        </div>
      )}
    </div>
  )
}

function zeichneStrich(ctx: CanvasRenderingContext2D, st: Strich, s: number) {
  if (st.length === 0) return
  if (st.length === 1) {
    // Tipp → Punkt
    ctx.beginPath()
    ctx.arc(st[0].x * s, st[0].y * s, LINIE_PX * 0.75, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.moveTo(st[0].x * s, st[0].y * s)
  for (const p of st.slice(1)) ctx.lineTo(p.x * s, p.y * s)
  ctx.stroke()
}
