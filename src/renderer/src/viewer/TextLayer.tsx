import { Fragment, useEffect, useMemo, useState } from 'react'
import { makeStyles } from '@fluentui/react-components'
import { getEngine } from '../engine/pdfiumEngine'
import { accent } from '../theme/surfaces'
import { contentVersion, usePageContentVersion } from '../store/pageContent'
import type { TextLine } from '../engine/types'

const useStyles = makeStyles({
  layer: {
    position: 'absolute',
    inset: 0,
    overflow: 'hidden',
    cursor: 'default',
    userSelect: 'text',
    '::selection': { backgroundColor: accent.selectionBg }
  },
  line: {
    position: 'absolute',
    whiteSpace: 'pre',
    cursor: 'text',
    color: 'transparent',
    transformOrigin: '0 0',
    '::selection': { backgroundColor: accent.selectionBg, color: 'transparent' }
  }
})

// Text is fetched once per page and kept, because selecting or scrolling back
// would otherwise ask the engine for the same lines again.
const MAX_CACHED_PAGES = 200
const cache = new Map<string, Promise<TextLine[]>>()

export function loadLines(docId: number, pageIndex: number): Promise<TextLine[]> {
  const key = `${docId}:${pageIndex}:${contentVersion(docId, pageIndex)}`
  const hit = cache.get(key)
  if (hit) {
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }
  const promise = getEngine().getPageText(docId, pageIndex)
  promise.catch(() => cache.delete(key))
  cache.set(key, promise)
  if (cache.size > MAX_CACHED_PAGES) cache.delete(cache.keys().next().value as string)
  return promise
}

export function forgetDocumentText(docId: number): void {
  const prefix = `${docId}:`
  for (const key of [...cache.keys()]) if (key.startsWith(prefix)) cache.delete(key)
}

let measureContext: CanvasRenderingContext2D | null = null
const MEASURE_FONT_PX = 100
const FONT_FAMILY = 'Arial, "Segoe UI", sans-serif'

function naturalWidth(text: string, fontPx: number): number {
  measureContext ??= document.createElement('canvas').getContext('2d')
  if (!measureContext) return 0
  measureContext.font = `${MEASURE_FONT_PX}px ${FONT_FAMILY}`
  return (measureContext.measureText(text).width * fontPx) / MEASURE_FONT_PX
}

interface TextLayerProps {
  docId: number
  pageIndex: number
  /** False when the document's owner has forbidden copying: the text can then not be selected. */
  allowCopy?: boolean
  /** CSS pixels per PDF point. */
  scale: number
}

/**
 * Invisible, selectable text laid over the rendered page. Each line is stretched
 * horizontally to the width PDFium measured, so selection lines up with the glyphs.
 */
export function TextLayer({ docId, pageIndex, scale, allowCopy = true }: TextLayerProps): React.JSX.Element {
  const styles = useStyles()
  const [lines, setLines] = useState<TextLine[]>([])
  // Text put onto the page in place (Fill & Sign) is read again.
  const version = usePageContentVersion(docId, pageIndex)

  useEffect(() => {
    let current = true
    loadLines(docId, pageIndex).then(
      (result) => current && setLines(result),
      () => current && setLines([])
    )
    return () => {
      current = false
    }
  }, [docId, pageIndex, version])

  const spans = useMemo(
    () =>
      lines.map((line, index) => {
        const height = line.height * scale
        const fontPx = Math.max(1, height / 1.15)
        const natural = naturalWidth(line.text, fontPx)
        const stretch = natural > 0 ? (line.width * scale) / natural : 1
        return (
          <Fragment key={index}>
            <span
              className={styles.line}
              style={{
                left: line.x * scale,
                top: line.y * scale,
                fontFamily: FONT_FAMILY,
                fontSize: fontPx,
                lineHeight: `${height}px`,
                transform: `scaleX(${stretch})`
              }}
            >
              {line.text}
            </span>
            {/* Absolutely positioned lines copy without a break, so add one. */}
            <br role="presentation" />
          </Fragment>
        )
      }),
    [lines, scale, styles.line]
  )

  return (
    <div
      className={styles.layer}
      style={allowCopy ? undefined : { userSelect: 'none', cursor: 'default' }}
      onCopy={(event) => {
        if (!allowCopy) event.preventDefault()
      }}
      data-text-layer=""
      data-doc={docId}
      data-page={pageIndex}
      data-scale={scale}
    >
      {spans}
    </div>
  )
}
