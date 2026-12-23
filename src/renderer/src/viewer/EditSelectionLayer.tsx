import { useEffect, useMemo, useRef, useState } from 'react'
import { makeStyles, tokens } from '@fluentui/react-components'
import { getEngine } from '../engine/pdfiumEngine'
import type { PageObject, TextBlock } from '../engine/types'
import {
  clearObjectSelection,
  deleteSelection,
  matchBlocks,
  matchTargets,
  objectBox,
  selectItems,
  selectionBox,
  toggleObject,
  transformSelection,
  useObjectEdit
} from '../store/objectedit'
import { useTextEdit } from '../store/textedit'
import { contentVersion, usePageContentVersion } from '../store/pageContent'
import { useWorkspace } from '../store/workspace'
import { boundsAfter, frameTransform, translate, type Frame } from './affine'
import { GRIPS, turnBy, type Grip } from './frameDrag'
import { layerPoint } from './geometry'
import { startGesture, useGroupLive } from './groupGesture'
import { gripDisplay, Handle, handleAt, handleVariant, isCompactFrame, rotatedResizeCursor, RotateHandle, rotatePlacement } from './Handle'
import { hitObject, objectsInside } from './objectHit'
import { blockBox, loadBlocks } from './pageBlocks'

/** How near a click must be to a line to be on it, in screen pixels. */
const REACH = 4

const useStyles = makeStyles({
  layer: { position: 'absolute', inset: 0, zIndex: 15, pointerEvents: 'none' },
  overlay: { position: 'absolute', inset: 0, zIndex: 19, pointerEvents: 'none' },
  surface: { position: 'absolute', inset: 0, pointerEvents: 'auto', touchAction: 'none' },
  marquee: { position: 'absolute', pointerEvents: 'none' },
  frame: { position: 'absolute', pointerEvents: 'none', boxSizing: 'border-box' },
  member: { position: 'absolute', pointerEvents: 'none', boxSizing: 'border-box' }
})

// Objects are read once per page and kept until the document is replaced (a new document id).
const cache = new Map<string, Promise<PageObject[]>>()
function loadObjects(docId: number, page: number): Promise<PageObject[]> {
  const key = `${docId}:${page}:${contentVersion(docId, page)}`
  const hit = cache.get(key)
  if (hit) return hit
  const promise = getEngine().getPageObjects(docId, page)
  promise.catch(() => cache.delete(key))
  cache.set(key, promise)
  if (cache.size > 100) cache.delete(cache.keys().next().value as string)
  return promise
}

interface Marquee {
  from: { x: number; y: number }
  to: { x: number; y: number }
  additive: boolean
  moved: boolean
  startX: number
  startY: number
}

/**
 * Shows what is on a page that is not text (shapes, lines, pictures) as things to click, drag, resize and delete while the Edit tool
 * is on, and the frame round whatever is selected, text blocks included. A click picks the topmost object under the pointer; Shift or
 * Ctrl adds to the selection; dragging on the empty page draws a rectangle that selects what it holds.
 */
export function EditSelectionLayer({ tabId, page, scale }: { tabId: string; page: number; scale: number }): React.JSX.Element | null {
  const styles = useStyles()
  const active = useWorkspace((s) => s.views[tabId]?.mode === 'edit' && s.views[tabId]?.tool === 'edit-text')
  const editing = useWorkspace((s) => s.views[tabId]?.mode === 'edit')
  const viewRotation = useWorkspace((s) => s.views[tabId]?.viewRotation ?? 0)
  const docId = useWorkspace((s) => s.documents[tabId]?.engineId)
  const size = useWorkspace((s) => s.documents[tabId]?.pages[page])
  const rotated = useWorkspace((s) => s.documents[tabId]?.rotated[page] ?? false)
  const selection = useObjectEdit((s) => (s.selection && s.selection.tabId === tabId && s.selection.page === page ? s.selection : null))
  const pending = useObjectEdit((s) => (s.pending && s.pending.tabId === tabId && s.pending.page === page ? s.pending : null))
  const busy = useObjectEdit((s) => s.busy)
  const textSession = useTextEdit((s) => s.session)
  const live = useGroupLive((s) => (s.tabId === tabId && s.page === page ? s.now : null))
  const liveGrip = useGroupLive((s) => (s.tabId === tabId && s.page === page ? s.grip : null))
  const [loaded, setLoaded] = useState<{ docId: number; objects: PageObject[]; blocks: TextBlock[] } | null>(null)
  const [hover, setHover] = useState<PageObject | null>(null)
  const [marquee, setMarqueeState] = useState<Marquee | null>(null)
  const marqueeRef = useRef<Marquee | null>(null)
  const setMarquee = (next: Marquee | null): void => {
    marqueeRef.current = next
    setMarqueeState(next)
  }
  const layer = useRef<HTMLDivElement>(null)
  const objects = useMemo(() => (loaded && loaded.docId === docId ? loaded.objects : []), [loaded, docId])
  const blocks = useMemo(() => (loaded && loaded.docId === docId ? loaded.blocks : []), [loaded, docId])

  const version = usePageContentVersion(docId, page)
  useEffect(() => {
    if (!editing || docId === undefined) return
    let current = true
    Promise.all([loadObjects(docId, page).catch(() => []), loadBlocks(docId, page).catch(() => [])]).then(([found, texts]) => current && setLoaded({ docId, objects: found, blocks: texts }))
    return () => {
      current = false
    }
  }, [editing, docId, page, version])

  // Something that has just been changed or added is selected again once the page has been read.
  useEffect(() => {
    if (!pending || !loaded || loaded.docId !== docId) return
    selectItems(tabId, page, matchTargets(loaded.objects, pending.targets), matchBlocks(loaded.blocks, pending.blocks))
    useObjectEdit.setState({ pending: null })
  }, [pending, loaded, docId, tabId, page])

  // Leaving Edit mode, or starting to type in a text block, puts the selection away.
  useEffect(() => {
    if (!editing && useObjectEdit.getState().selection?.tabId === tabId) clearObjectSelection()
  }, [editing, tabId])
  useEffect(() => {
    if (textSession && useObjectEdit.getState().selection?.tabId === tabId) useObjectEdit.setState({ selection: null })
  }, [textSession, tabId])

  const chosen = selection?.objects ?? []
  const chosenBlocks = selection?.blocks ?? []
  const hasSelection = chosen.length + chosenBlocks.length > 0

  useEffect(() => {
    if (!hasSelection) return
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      if (useTextEdit.getState().session || useObjectEdit.getState().busy) return
      const current = useObjectEdit.getState().selection
      if (!current) return
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        void deleteSelection(current.tabId, current.page, current.objects, current.blocks)
      } else if (event.key.startsWith('Arrow') && !event.repeat) {
        event.preventDefault()
        const step = event.shiftKey ? 10 : 1
        const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
        const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
        void transformSelection(current.tabId, current.page, current.objects, current.blocks, translate(dx, dy), 'Move selection')
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [hasSelection])

  if (!active || rotated || !size) return null

  const frame = selectionBox(chosen, chosenBlocks)
  const shown = live ?? frame
  // Text that is turned can be moved but not stretched.
  const stretchable = chosenBlocks.every((block) => block.angle === 0)
  const toPoint = (event: { clientX: number; clientY: number }): { x: number; y: number } => {
    const point = layerPoint(layer.current!, event.clientX, event.clientY, viewRotation)
    return { x: point.x / scale, y: point.y / scale }
  }

  const hitAt = (event: React.PointerEvent): PageObject | null => {
    const point = toPoint(event)
    return hitObject(objects, point.x, point.y, REACH / scale, size)
  }

  const begin = (event: { clientX: number; clientY: number }, grip: Grip, start: Frame, items: { objects: PageObject[]; blocks: TextBlock[] }, onClick?: () => void): void => {
    const bounds = layer.current?.getBoundingClientRect()
    startGesture({
      tabId,
      page,
      scale,
      grip,
      startX: event.clientX,
      startY: event.clientY,
      start,
      objects: items.objects,
      blocks: items.blocks,
      pageSize: size,
      keepRatio: items.objects.length === 1 && items.blocks.length === 0 && (items.objects[0].kind === 'image' || items.objects[0].tagged),
      centre: grip === 'rotate' && bounds ? { x: bounds.left + (start.x + start.width / 2) * scale, y: bounds.top + (start.y + start.height / 2) * scale } : undefined,
      onClick
    })
  }

  const surfaceDown = (event: React.PointerEvent): void => {
    if (busy || event.button !== 0) return
    const additive = event.shiftKey || event.ctrlKey || event.metaKey
    const hit = hitAt(event)
    const point = toPoint(event)
    if (hit) {
      if (additive) {
        toggleObject(tabId, page, hit)
        return
      }
      let group = { objects: chosen, blocks: chosenBlocks }
      if (!chosen.some((object) => object.index === hit.index)) {
        group = { objects: [hit], blocks: [] }
        selectItems(tabId, page, group.objects, group.blocks)
      }
      const start = selectionBox(group.objects, group.blocks)!
      // A click on one of several selected things picks just that one.
      const onClick = group.objects.length + group.blocks.length > 1 && chosen.some((object) => object.index === hit.index) ? () => selectItems(tabId, page, [hit], []) : undefined
      begin(event, 'move', start, group, onClick)
      return
    }
    if (!additive) clearObjectSelection()
    event.currentTarget.setPointerCapture(event.pointerId)
    setMarquee({ from: point, to: point, additive, moved: false, startX: event.clientX, startY: event.clientY })
  }

  const move = (event: React.PointerEvent): void => {
    const current = marqueeRef.current
    if (current) {
      setMarquee({ ...current, to: toPoint(event), moved: current.moved || Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > 3 })
      return
    }
    if (!busy && event.buttons === 0) {
      const over = hitAt(event)
      setHover((now) => (now?.index === over?.index ? now : over))
    }
  }

  const end = (event: React.PointerEvent): void => {
    const current = marqueeRef.current
    setMarquee(null)
    if (!current || !current.moved) return
    const to = toPoint(event)
    const area = { x: Math.min(current.from.x, to.x), y: Math.min(current.from.y, to.y), width: Math.abs(to.x - current.from.x), height: Math.abs(to.y - current.from.y) }
    const insideObjects = objectsInside(objects, area)
    // A text block counts when at least half of it is in the rectangle.
    const insideBlocks = blocks.filter((block) => {
      const box = blockBox(block)
      const w = Math.min(area.x + area.width, box.x + box.width) - Math.max(area.x, box.x)
      const h = Math.min(area.y + area.height, box.y + box.height) - Math.max(area.y, box.y)
      return w > 0 && h > 0 && (w * h) / Math.max(box.width * box.height, 1e-6) >= 0.5
    })
    const baseObjects = current.additive ? chosen : []
    const baseBlocks = current.additive ? chosenBlocks : []
    selectItems(
      tabId,
      page,
      [...baseObjects, ...insideObjects.filter((object) => !baseObjects.some((other) => other.index === object.index))],
      [...baseBlocks, ...insideBlocks.filter((block) => !baseBlocks.some((other) => Math.abs(other.x - block.x) < 0.5 && Math.abs(other.y - block.y) < 0.5))]
    )
  }

  const beginGrip = (event: React.PointerEvent, grip: Grip): void => {
    if (busy || event.button !== 0 || !frame) return
    event.stopPropagation()
    event.preventDefault()
    begin(event, grip, frame, { objects: chosen, blocks: chosenBlocks })
  }

  const outlineOf = (object: PageObject): React.JSX.Element => {
    const shapes = object.outline?.map((piece, index) => {
      const points: string[] = []
      for (let i = 0; i < piece.points.length; i += 2) points.push(`${piece.points[i] * scale},${piece.points[i + 1] * scale}`)
      if (piece.closed) points.push(`${piece.points[0] * scale},${piece.points[1] * scale}`)
      return <polyline key={index} points={points.join(' ')} />
    }) ?? [<rect key="r" x={object.x * scale} y={object.y * scale} width={object.width * scale} height={object.height * scale} />]
    return (
      <svg style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' }} fill="none" strokeLinejoin="round" strokeLinecap="round">
        <g stroke="rgba(255, 255, 255, 0.78)" strokeWidth={3.5}>
          {shapes}
        </g>
        <g stroke={tokens.colorBrandStroke1} strokeWidth={1.5}>
          {shapes}
        </g>
      </svg>
    )
  }
  const hoverShown = hover && !chosen.some((object) => object.index === hover.index) && !live && !marquee ? hover : null
  // A line has no height or width to take hold of, so its box is drawn at least a few pixels across.
  const box = (f: Frame): React.CSSProperties => {
    const wide = Math.max(f.width * scale, 6)
    const high = Math.max(f.height * scale, 6)
    return {
      left: f.x * scale - (wide - f.width * scale) / 2,
      top: f.y * scale - (high - f.height * scale) / 2,
      width: wide,
      height: high,
      ...((f.angle ?? 0) !== 0 ? { transform: `rotate(${f.angle}deg)` } : {})
    }
  }
  const thinX = !!shown && shown.height < 1
  const thinY = !!shown && shown.width < 1
  const picture = chosen.length === 1 && chosenBlocks.length === 0 && chosen[0].kind === 'image'
  const fillOnly = chosen.length === 1 && chosenBlocks.length === 0 && chosen[0].tagged
  const many = chosen.length + chosenBlocks.length > 1
  const shownW = shown ? Math.max(shown.width * scale, 6) : 0
  const shownH = shown ? Math.max(shown.height * scale, 6) : 0
  const shownAngle = shown?.angle ?? 0
  const shownBottomY = shown ? shown.y + shown.height / 2 + turnBy(0, shown.height / 2, shownAngle)[1] : 0
  const placement = rotatePlacement(shownBottomY, size.height, scale)
  // Everything in a group shows its own secondary box, moved along with the drag.
  const groupMove = live && frame && many ? frameTransform(frame, live) : null

  return (
    <>
    <div className={styles.layer} ref={layer}>
      <div
        className={styles.surface}
        data-object-surface
        style={{ cursor: hover ? 'pointer' : 'default' }}
        onPointerDown={surfaceDown}
        onPointerMove={move}
        onPointerUp={end}
        onPointerLeave={() => setHover(null)}
      />
      {hoverShown && outlineOf(hoverShown)}
      {marquee && marquee.moved && (
        <div
          className={`${styles.marquee} folio-sel-marquee`}
          style={{
            left: Math.min(marquee.from.x, marquee.to.x) * scale,
            top: Math.min(marquee.from.y, marquee.to.y) * scale,
            width: Math.abs(marquee.to.x - marquee.from.x) * scale,
            height: Math.abs(marquee.to.y - marquee.from.y) * scale
          }}
        />
      )}
    </div>
    <div className={styles.overlay}>
      {many &&
        chosen.map((object) => <div key={`o${object.index}`} className={`${styles.member} folio-sel-member`} style={box(groupMove ? { ...objectBox(object), ...boundsAfter(objectBox(object), groupMove) } : objectBox(object))} />)}
      {many &&
        chosenBlocks.map((block, index) => <div key={`b${index}`} className={`${styles.member} folio-sel-member`} style={box(groupMove ? boundsAfter(blockBox(block), groupMove) : blockBox(block))} />)}
      {shown && hasSelection && (
        <div className={`${styles.frame} folio-sel-frame${isCompactFrame(shownW, shownH) ? ' folio-sel-frame--compact' : ''}`} style={box(shown)} data-object-frame>
          {!busy &&
            stretchable &&
            GRIPS.filter((item) => !(thinX && /[ns]/.test(item.grip)) && !(thinY && /[ew]/.test(item.grip)) && (!fillOnly || item.grip.length === 2)).map((item) => {
              const display = gripDisplay(item.grip, shownW, shownH)
              if (!display.visible) return null
              return (
                <Handle
                  key={item.grip}
                  variant={handleVariant(item.grip)}
                  compact={display.compact}
                  dragging={liveGrip === item.grip}
                  cursor={rotatedResizeCursor(item.grip, shownAngle)}
                  style={handleAt(item.x, item.y)}
                  onPointerDown={(event) => beginGrip(event, item.grip)}
                />
              )
            })}
          {!busy && picture && (
            <RotateHandle
              placement={placement}
              angle={shownAngle}
              dragging={liveGrip === 'rotate'}
              onPointerDown={(event) => beginGrip(event, 'rotate')}
            />
          )}
        </div>
      )}
    </div>
    </>
  )
}
