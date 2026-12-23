import { useEffect, useState } from 'react'
import { makeStyles, tokens } from '@fluentui/react-components'
import type { PageRect } from '../engine/types'
import { addButtonTo, addLinkTo, stopPlacement, usePlacement } from '../store/content'
import { useWorkspace } from '../store/workspace'

const useStyles = makeStyles({
  surface: { position: 'absolute', inset: 0, zIndex: 40, cursor: 'crosshair', touchAction: 'none' },
  draft: {
    position: 'absolute',
    boxSizing: 'border-box',
    borderRadius: '2px',
    border: `1.5px dashed ${tokens.colorBrandStroke1}`,
    backgroundColor: 'color-mix(in srgb, var(--colorBrandStroke1) 10%, transparent)',
    pointerEvents: 'none'
  }
})

const BUTTON_SIZE = { width: 140, height: 32 }
const MIN = 8

/** While a link or a button is being placed: a surface over the page to draw its rectangle on (a click places a button at a standard size). */
export function PlaceLayer({ tabId, page, scale }: { tabId: string; page: number; scale: number }): React.JSX.Element | null {
  const styles = useStyles()
  const placing = usePlacement((s) => (s.placing && s.placing.tabId === tabId ? s.placing : null))
  const size = useWorkspace((s) => s.documents[tabId]?.pages[page])
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)

  useEffect(() => {
    if (!placing) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setDrag(null)
        stopPlacement()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [placing])

  if (!placing || !size) return null

  const point = (event: React.PointerEvent): [number, number] => {
    const bounds = event.currentTarget.getBoundingClientRect()
    return [Math.min(Math.max((event.clientX - bounds.left) / scale, 0), size.width), Math.min(Math.max((event.clientY - bounds.top) / scale, 0), size.height)]
  }

  const finish = (): void => {
    const area = drag
    setDrag(null)
    if (!area) return
    let rect: PageRect = { x: Math.min(area.x0, area.x1), y: Math.min(area.y0, area.y1), width: Math.abs(area.x1 - area.x0), height: Math.abs(area.y1 - area.y0) }
    if (rect.width < MIN || rect.height < MIN) {
      if (placing.kind === 'link') {
        useWorkspace.getState().notify('info', 'Drag on the page to draw the link area.')
        return
      }
      rect = {
        x: Math.min(Math.max(area.x0 - BUTTON_SIZE.width / 2, 0), size.width - BUTTON_SIZE.width),
        y: Math.min(Math.max(area.y0 - BUTTON_SIZE.height / 2, 0), size.height - BUTTON_SIZE.height),
        ...BUTTON_SIZE
      }
    }
    stopPlacement()
    const target = { page, rect, url: placing.url, targetPage: placing.targetPage }
    void (placing.kind === 'link' ? addLinkTo(tabId, { ...target, style: placing.style }) : addButtonTo(tabId, { ...target, caption: placing.caption ?? 'Button' }))
  }

  const rect = drag ? { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), width: Math.abs(drag.x1 - drag.x0), height: Math.abs(drag.y1 - drag.y0) } : null

  return (
    <div
      className={styles.surface}
      data-place-surface
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        const [x, y] = point(event)
        setDrag({ x0: x, y0: y, x1: x, y1: y })
      }}
      onPointerMove={(event) => {
        if (!drag) return
        const [x, y] = point(event)
        setDrag({ ...drag, x1: x, y1: y })
      }}
      onPointerUp={finish}
    >
      {rect && <div className={styles.draft} style={{ left: rect.x * scale, top: rect.y * scale, width: rect.width * scale, height: rect.height * scale }} />}
    </div>
  )
}
