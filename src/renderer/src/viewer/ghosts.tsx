import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import type { PageShape } from '../engine/types'
import { useMarkup } from '../store/markup'
import { useWorkspace } from '../store/workspace'
import { usePaintedRevision } from './paint'

/**
 * Something that has just been committed (a shape drawn, text typed, a signature placed) and is still on its way into the page.
 * The engine adds it and the page is drawn again, which takes a moment; without this the thing would vanish when the pointer is
 * released or the text box closes and come back when the new page arrives. A ghost is a stand-in drawn at the same place, kept
 * until the page that contains the real thing has been drawn, so there is no gap.
 */
interface Ghost {
  id: number
  node: React.ReactNode
  /** The page revision that contains the real thing; null while the engine is still working. */
  until: number | null
  cleanup?: () => void
}

/** A ghost that is never replaced (the page was never drawn, the work failed in a way that left no mark) is dropped after this long. */
const GIVE_UP_MS = 8000

export function useGhosts(tabId: string, page: number): { ghosts: React.ReactNode; hold: (node: React.ReactNode, work: Promise<unknown>, cleanup?: () => void) => void } {
  const [list, setList] = useState<Ghost[]>([])
  const docId = useWorkspace((s) => s.documents[tabId]?.engineId)
  const painted = usePaintedRevision(docId, page)
  const nextId = useRef(1)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const drop = useCallback((id: number) => {
    setList((current) => {
      const found = current.find((ghost) => ghost.id === id)
      found?.cleanup?.()
      return current.filter((ghost) => ghost.id !== id)
    })
  }, [])

  const hold = useCallback(
    (node: React.ReactNode, work: Promise<unknown>, cleanup?: () => void): void => {
      const id = nextId.current++
      setList((current) => [...current, { id, node, until: null, cleanup }])
      const settle = (): void => {
        if (!mounted.current) return
        const revision = useMarkup.getState().docs[tabId]?.revisions[page] ?? 0
        setList((current) => current.map((ghost) => (ghost.id === id ? { ...ghost, until: revision } : ghost)))
      }
      void work.then(settle, settle)
      setTimeout(() => mounted.current && drop(id), GIVE_UP_MS)
    },
    [tabId, page, drop]
  )

  // Once the page that holds the real thing has been drawn, the stand-in goes.
  useEffect(() => {
    const done = list.filter((ghost) => ghost.until !== null && painted >= ghost.until)
    if (done.length > 0) for (const ghost of done) drop(ghost.id)
  }, [list, painted, drop])

  return {
    ghosts: list.map((ghost) => <Fragment key={ghost.id}>{ghost.node}</Fragment>),
    hold
  }
}

const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`

/** Shapes Fill & Sign is drawing onto the page (a check mark, a cross, a line), drawn over the page at the same place. */
export function GhostShapes({ shapes, scale }: { shapes: PageShape[]; scale: number }): React.JSX.Element {
  return (
    <svg aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }}>
      {shapes.map((shape, index) => {
        const strokes = [shape.points, ...(shape.subpaths ?? [])]
        const common = { stroke: css(shape.color), strokeWidth: shape.width * scale, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
        return strokes.map((stroke, strokeIndex) => {
          const points = stroke.map((p) => `${p.x * scale},${p.y * scale}`).join(' ')
          return shape.closed ? (
            <polygon key={`${index}:${strokeIndex}`} points={points} fill={shape.fill ? css(shape.color) : 'none'} {...common} />
          ) : (
            <polyline key={`${index}:${strokeIndex}`} points={points} fill="none" {...common} />
          )
        })
      })}
    </svg>
  )
}

/** Text that was just typed, laid out the way the text box it came from had it, so nothing moves when the box goes. */
export function GhostText({
  left,
  top,
  minWidth,
  minHeight,
  fontSize,
  color,
  text,
  opaque
}: {
  left: number
  top: number
  minWidth: number
  minHeight: number
  fontSize: number
  color: string
  text: string
  /** Hides what is under it (text being changed: the old text is still in the page). */
  opaque?: boolean
}): React.JSX.Element {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        left,
        top,
        minWidth,
        minHeight,
        boxSizing: 'border-box',
        padding: '1px 2px',
        fontSize,
        lineHeight: 1.2,
        color,
        fontFamily: 'Arial, "Segoe UI", sans-serif',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        pointerEvents: 'none',
        backgroundColor: opaque ? '#ffffff' : undefined
      }}
    >
      {text}
    </div>
  )
}

/** A picture (a signature, a stamp) on its way onto the page. */
export function GhostPicture({ src, left, top, width, height }: { src: string; left: number; top: number; width: number; height: number }): React.JSX.Element {
  return <img aria-hidden="true" alt="" src={src} draggable={false} style={{ position: 'absolute', left, top, width, height, pointerEvents: 'none' }} />
}
