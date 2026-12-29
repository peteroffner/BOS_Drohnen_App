import { FOTO_MAX_BYTES, LageFehler, zielGroesse } from './logik'

const MAX_EINGABE_BYTES = 40 * 1024 * 1024

/**
 * Bild auf max. 2048 px verkleinern und als JPEG neu kodieren. Durch das Neuzeichnen
 * gehen alle Metadaten (EXIF, GPS, Gerätedaten) verloren; die Ausrichtung wird vorher angewendet.
 */
export async function fotoAufbereiten(datei: Blob): Promise<Blob> {
  if (!datei.type.startsWith('image/') || datei.type === 'image/svg+xml') throw new LageFehler('Bitte ein Foto auswählen.')
  if (datei.size > MAX_EINGABE_BYTES) throw new LageFehler('Das Bild ist zu groß.')
  let bild: ImageBitmap
  try {
    bild = await createImageBitmap(datei, { imageOrientation: 'from-image' })
  } catch {
    throw new LageFehler('Das Bildformat wird nicht unterstützt.')
  }
  const { breite, hoehe } = zielGroesse(bild.width, bild.height)
  const canvas = document.createElement('canvas')
  canvas.width = breite
  canvas.height = hoehe
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new LageFehler('Das Bild kann auf diesem Gerät nicht verarbeitet werden.')
  ctx.fillStyle = '#fff' // Transparenz wird in JPEG sonst schwarz
  ctx.fillRect(0, 0, breite, hoehe)
  ctx.drawImage(bild, 0, 0, breite, hoehe)
  bild.close()
  const jpeg = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
  if (!jpeg || jpeg.size > FOTO_MAX_BYTES) throw new LageFehler('Das Bild konnte nicht verarbeitet werden.')
  return jpeg
}
