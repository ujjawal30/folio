import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { makeStyles, tokens } from '@fluentui/react-components'
import { getEngine } from '../engine/pdfiumEngine'
import type { PixelRegion, RenderJob } from '../engine/types'
import { bitmapKey, cacheBitmap, getCachedBitmap } from './bitmapCache'
import { dirtySince, markPainted, type DirtyBox } from './paint'

const useStyles = makeStyles({
  frame: {
    position: 'absolute',
    backgroundColor: '#ffffff',
    boxShadow: tokens.shadow8
  },
  canvas: { display: 'block', width: '100%', height: '100%' },
  error: {
    position: 'absolute',
    inset: 0,
    display: 'grid',
    placeItems: 'center',
    color: '#5c5c5c',
    fontSize: tokens.fontSizeBase200,
    textAlign: 'center',
    padding: tokens.spacingHorizontalS
  }
})

interface PageCanvasProps {
  docId: number
  pageIndex: number
  /** On-screen size in CSS pixels. */
  width: number
  height: number
  style?: CSSProperties
  /** Lower runs first in the render queue. */
  priority?: number
  /** Bumped when the page content changes, to render it again. */
  revision?: number
  className?: string
  /** The view's turn in degrees, so layers that read screen positions can undo it. */
  turn?: number
  /** The page's size in points. With `partial`, it lets an edit that says where it touched draw only that part again. */
  pageSize?: { width: number; height: number }
  /** True when the page may be drawn in parts (it is not turned by a /Rotate entry). */
  partial?: boolean
  /** The page in the main view, as opposed to a thumbnail: what it has drawn is what things waiting for the page (ghosts) wait for. */
  main?: boolean
  /** Layers drawn above the page bitmap, such as search highlights and text. */
  children?: React.ReactNode
}

/** Past this share of the page a part is not worth the trouble: the whole page is drawn. */
const MAX_PARTIAL_SHARE = 0.6

/** The pixels of a canvas that a box of the page covers, with a pixel of margin for anti-aliasing; null when it is not worth a part. */
function regionOf(box: DirtyBox, scale: number, canvasWidth: number, canvasHeight: number): PixelRegion | null {
  const x0 = Math.max(0, Math.floor(box.x * scale) - 1)
  const y0 = Math.max(0, Math.floor(box.y * scale) - 1)
  const x1 = Math.min(canvasWidth, Math.ceil((box.x + box.width) * scale) + 1)
  const y1 = Math.min(canvasHeight, Math.ceil((box.y + box.height) * scale) + 1)
  const width = x1 - x0
  const height = y1 - y0
  if (width <= 0 || height <= 0) return null
  if (width * height > MAX_PARTIAL_SHARE * canvasWidth * canvasHeight) return null
  return { x: x0, y: y0, width, height }
}

/**
 * One rendered page. While a sharper render is pending, the previous bitmap is
 * stretched to the new size so zooming never flashes blank. An edit that says where it
 * touched the page draws only that part again.
 */
export function PageCanvas({
  docId,
  pageIndex,
  width,
  height,
  style,
  priority = 0,
  revision = 0,
  className,
  turn,
  pageSize,
  partial = false,
  main = false,
  children
}: PageCanvasProps): React.JSX.Element {
  const styles = useStyles()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hasDrawn = useRef(false)
  const lastRevision = useRef(revision)
  /** What the canvas shows now: which document, at what width, and the revision of the page. */
  const shown = useRef<{ docId: number; width: number; revision: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const pixelWidth = Math.max(1, Math.round(width * window.devicePixelRatio))

  useEffect(() => {
    const done = (): void => {
      hasDrawn.current = true
      shown.current = { docId, width: pixelWidth, revision }
      if (main) markPainted(docId, pageIndex, revision)
      setFailed(false)
    }
    const draw = (bitmap: ImageBitmap): void => {
      const canvas = canvasRef.current
      if (!canvas) return
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
      done()
    }

    const key = bitmapKey(docId, pageIndex, pixelWidth, revision)
    const cached = getCachedBitmap(key)
    if (cached) {
      draw(cached)
      lastRevision.current = revision
      return
    }

    // An edit should show at once; only zoom gestures need to settle first.
    const edited = lastRevision.current !== revision
    lastRevision.current = revision

    // Where the page differs from what the canvas shows, when that is known and the canvas is at this width.
    let region: PixelRegion | null = null
    const canvas = canvasRef.current
    const before = shown.current
    if (edited && partial && pageSize && canvas && before && before.docId === docId && before.width === pixelWidth && before.revision < revision && canvas.width === pixelWidth) {
      const box = dirtySince(docId, pageIndex, before.revision, revision)
      if (box) region = regionOf(box, pixelWidth / pageSize.width, canvas.width, canvas.height)
    }

    let job: RenderJob | null = null
    const whole = (): void => {
      // An edited page goes ahead of the others waiting to be drawn.
      job = getEngine().renderPage(docId, pageIndex, pixelWidth, edited ? Math.min(priority, -1) : priority)
      job.promise.then(
        (bitmap) => {
          cacheBitmap(key, bitmap)
          draw(bitmap)
        },
        (error: unknown) => {
          if (!(error instanceof DOMException && error.name === 'AbortError')) setFailed(true)
        }
      )
    }
    const part = (area: PixelRegion): void => {
      job = getEngine().renderRegion(docId, pageIndex, pixelWidth, area, Math.min(priority, -1))
      job.promise.then(
        (bitmap) => {
          const target = canvasRef.current
          if (!target || target.width !== pixelWidth) {
            bitmap.close()
            return whole()
          }
          target.getContext('2d')?.drawImage(bitmap, area.x, area.y)
          bitmap.close()
          done()
          // The page as it now is, for when it is shown again at this width.
          void createImageBitmap(target).then((whole) => cacheBitmap(key, whole))
        },
        (error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') return
          // This page can't be drawn in parts (or the engine says so): draw all of it.
          whole()
        }
      )
    }

    // Wait for zoom gestures to settle, but paint the first render immediately. A thumbnail of an edited page can wait a moment too,
    // so the pages being worked on are not slowed by the small ones.
    const delay = hasDrawn.current && !edited ? 120 : edited && priority > 0 ? 400 : 0
    const timer = setTimeout(() => (region ? part(region) : whole()), delay)
    return () => {
      clearTimeout(timer)
      job?.cancel()
    }
  }, [docId, pageIndex, pixelWidth, priority, revision, partial, pageSize?.width, main])

  return (
    <div className={`${styles.frame} ${className ?? ''}`} style={{ ...style, width, height }} data-view-rotation={turn ?? 0}>
      <canvas ref={canvasRef} className={styles.canvas} />
      {failed && !hasDrawn.current && <div className={styles.error}>Couldn’t load this page. Try again, or reopen the document.</div>}
      {children}
    </div>
  )
}
