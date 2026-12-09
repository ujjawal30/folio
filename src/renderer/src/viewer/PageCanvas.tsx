import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { makeStyles, tokens } from '@fluentui/react-components'
import { getEngine } from '../engine/pdfiumEngine'
import type { RenderJob } from '../engine/types'
import { bitmapKey, cacheBitmap, getCachedBitmap } from './bitmapCache'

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
  /** Layers drawn above the page bitmap, such as search highlights and text. */
  children?: React.ReactNode
}

/**
 * One rendered page. While a sharper render is pending, the previous bitmap is
 * stretched to the new size so zooming never flashes blank.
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
  children
}: PageCanvasProps): React.JSX.Element {
  const styles = useStyles()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hasDrawn = useRef(false)
  const lastRevision = useRef(revision)
  const [failed, setFailed] = useState(false)
  const pixelWidth = Math.max(1, Math.round(width * window.devicePixelRatio))

  useEffect(() => {
    const draw = (bitmap: ImageBitmap): void => {
      const canvas = canvasRef.current
      if (!canvas) return
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
      hasDrawn.current = true
      setFailed(false)
    }

    const key = bitmapKey(docId, pageIndex, pixelWidth, revision)
    const cached = getCachedBitmap(key)
    if (cached) {
      draw(cached)
      return
    }

    // An edit should show at once; only zoom gestures need to settle first.
    const edited = lastRevision.current !== revision
    lastRevision.current = revision
    let job: RenderJob | null = null
    // Wait for zoom gestures to settle, but paint the first render immediately.
    const timer = setTimeout(
      () => {
        job = getEngine().renderPage(docId, pageIndex, pixelWidth, priority)
        job.promise.then(
          (bitmap) => {
            cacheBitmap(key, bitmap)
            draw(bitmap)
          },
          (error: unknown) => {
            if (!(error instanceof DOMException && error.name === 'AbortError')) setFailed(true)
          }
        )
      },
      hasDrawn.current && !edited ? 120 : 0
    )
    return () => {
      clearTimeout(timer)
      job?.cancel()
    }
  }, [docId, pageIndex, pixelWidth, priority, revision])

  return (
    <div className={`${styles.frame} ${className ?? ''}`} style={{ ...style, width, height }} data-view-rotation={turn ?? 0}>
      <canvas ref={canvasRef} className={styles.canvas} />
      {failed && !hasDrawn.current && <div className={styles.error}>Couldn’t load this page. Try again, or reopen the document.</div>}
      {children}
    </div>
  )
}
