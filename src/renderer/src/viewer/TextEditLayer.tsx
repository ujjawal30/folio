import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { makeStyles, Menu, MenuDivider, MenuItem, MenuList, MenuPopover, tokens } from '@fluentui/react-components'
import type { TextBlock } from '../engine/types'
import { selectionBox, selectItems, toggleBlock, useObjectEdit } from '../store/objectedit'
import { baseStyle, commitText, editArea, styledNow, styledParagraphs, useTextEdit } from '../store/textedit'
import type { RichDoc } from '../store/richtext'
import type { EditorView } from 'prosemirror-view'
import { usePageContentVersion } from '../store/pageContent'
import { useWorkspace } from '../store/workspace'
import { askForLink } from './CreateLinkDialog'
import { layerPoint } from './geometry'
import { startGesture } from './groupGesture'
import { loadBlocks, sameBlock } from './pageBlocks'
import { Handle, handleCenter, handleVariant, gripDisplay, isCompactFrame, ROTATE_GAP, ROTATE_SIZE, rotatedResizeCursor, RotateHandle, rotatePlacement } from './Handle'
import { paperAround } from './paperColor'
import { pointMenu, useBlockPageScroll } from './pointMenu'
import { createEditor, destroyEditor, replaceEditorDoc, selectEverything } from './richEditor'
import { ensureLoaded, fontMetrics, layoutRuns, resolveFont, useFonts } from './textFonts'

const BAND = 8
const FRAME_PAD_X = 5
const FRAME_PAD_Y = 4
const MIN_WIDTH = 24
const DRAG_START = 4
const MIN_SIZE = 4
const MAX_SIZE = 400

/** A vector turned by degrees clockwise on the screen (y points down). */
const turn = (x: number, y: number, degrees: number): [number, number] => {
  const radians = (degrees * Math.PI) / 180
  return [x * Math.cos(radians) - y * Math.sin(radians), x * Math.sin(radians) + y * Math.cos(radians)]
}

const useStyles = makeStyles({
  layer: { position: 'absolute', inset: 0, zIndex: 18, pointerEvents: 'none' },
  block: {
    position: 'absolute',
    pointerEvents: 'auto',
    cursor: 'text',
    boxSizing: 'border-box',
    touchAction: 'none'
  },
  // The Text tool's surface: a click or a drag on the page starts new text.
  addSurface: { position: 'absolute', inset: 0, pointerEvents: 'auto', cursor: 'text', touchAction: 'none' },
  addBand: { position: 'absolute', pointerEvents: 'none', borderRadius: '2px', border: `1px dashed ${tokens.colorBrandStroke1}`, backgroundColor: 'color-mix(in srgb, var(--colorBrandStroke1) 10%, transparent)' },
  cover: { position: 'absolute', zIndex: 24, pointerEvents: 'none' },
  editor: {
    position: 'absolute',
    zIndex: 25,
    pointerEvents: 'auto',
    boxSizing: 'content-box',
    margin: 0,
    padding: 0,
    border: 'none',
    outline: 'none',
    backgroundColor: 'transparent',
    resize: 'none',
    overflow: 'hidden',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
    fontKerning: 'none',
    fontVariantLigatures: 'none'
  },
  grip: { position: 'absolute', zIndex: 25, pointerEvents: 'auto', touchAction: 'none' }
})

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`

/** The style that turns a block's outline about the point its angle is measured from (its first line's start). */
function turnedAbout(block: TextBlock, scale: number, margin: number): React.CSSProperties {
  if (block.angle === 0) return {}
  return { transform: `rotate(${block.angle}deg)`, transformOrigin: `${block.x * scale - (block.x * scale - margin)}px ${block.lines[0].baseline * scale - (block.y * scale - margin)}px` }
}

type Gesture = 'move' | 'west' | 'east' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'rotate'

/** Shows each block of text on a page as something to click and retype, move or resize, while the Edit text tool is on. */
export function TextEditLayer({ tabId, page, scale }: { tabId: string; page: number; scale: number }): React.JSX.Element | null {
  const styles = useStyles()
  const active = useWorkspace((s) => s.views[tabId]?.mode === 'edit')
  const adding = useWorkspace((s) => s.views[tabId]?.mode === 'edit' && s.views[tabId]?.tool === 'edit-add-text')
  const viewRotation = useWorkspace((s) => s.views[tabId]?.viewRotation ?? 0)
  const docId = useWorkspace((s) => s.documents[tabId]?.engineId)
  const pageSize = useWorkspace((s) => s.documents[tabId]?.pages[page])
  const rotated = useWorkspace((s) => s.documents[tabId]?.rotated[page] ?? false)
  const session = useTextEdit((s) => (s.session && s.session.tabId === tabId && s.session.page === page ? s.session : null))
  const busy = useTextEdit((s) => s.busy)
  const chosen = useObjectEdit((s) => (s.selection && s.selection.tabId === tabId && s.selection.page === page ? s.selection : null))
  const system = useFonts((s) => s.system)
  const [blocks, setBlocks] = useState<TextBlock[]>([])
  const [, setFontsReady] = useState(0)
  const [boxHeight, setBoxHeight] = useState(0)
  const [activeGrip, setActiveGrip] = useState<Gesture | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; hasSelection: boolean } | null>(null)
  useBlockPageScroll(!!menu)
  const editor = useRef<HTMLDivElement>(null)
  // The editor on the block being typed in, and the document it last gave (so a change that came from elsewhere can be told from its own).
  const view = useRef<EditorView | null>(null)
  const lastDoc = useRef<RichDoc | null>(null)
  // A block being dragged before it is selected: waits for a few pixels of movement to tell a click from a drag.
  const pending = useRef<{ block: TextBlock; x: number; y: number; dx: number; dy: number; state: 'pending' | 'starting' | 'moving'; left: number; baseline: number } | null>(null)
  // A move or a width change of the selected block.
  const gesture = useRef<{ kind: Gesture; x: number; y: number; left: number; width: number; baseline: number; size: number; angle: number; height: number; offset: number; centre: number; turn?: { cx: number; cy: number; from: number; gain: number } } | null>(null)
  const layer = useRef<HTMLDivElement>(null)
  // The colour of the page around the block being retyped, which the cover over the old text takes so it does not show as a white box.
  const [paper, setPaper] = useState<string | null>(null)
  const coveredBlock = session && !session.isNew ? session.block : null
  useLayoutEffect(() => {
    const canvas = layer.current?.parentElement?.querySelector('canvas')
    if (!coveredBlock || !canvas || !layer.current) {
      setPaper(null)
      return
    }
    setPaper(paperAround(canvas, { x: coveredBlock.x * scale, y: coveredBlock.y * scale, width: coveredBlock.width * scale, height: coveredBlock.height * scale }, layer.current.offsetWidth))
    // Looked at when the block is picked, while the page still shows its old text and what is around it.
  }, [coveredBlock]) // eslint-disable-line react-hooks/exhaustive-deps
  // The Text tool's drag on the page (points from the page's top-left), which sets the width of the new text.
  const [addDrag, setAddDrag] = useState<{ from: { x: number; y: number }; to: { x: number; y: number } } | null>(null)

  useEffect(() => {
    if (!active) return
    useFonts.getState().load()
  }, [active])

  const version = usePageContentVersion(docId, page)
  useEffect(() => {
    if (!active || docId === undefined) return
    let current = true
    loadBlocks(docId, page).then(
      (result) => current && setBlocks(result),
      () => current && setBlocks([])
    )
    return () => {
      current = false
    }
  }, [active, docId, page, version])

  // Leaving the mode writes what was typed.
  useEffect(() => {
    if (!active && useTextEdit.getState().session?.tabId === tabId) void commitText()
  }, [active, tabId])

  const font = useMemo(() => (session ? resolveFont({ family: session.family, bold: session.bold, italic: session.italic }, system) : null), [session, system])
  useEffect(() => {
    if (!font) return
    let current = true
    ensureLoaded(font).then(
      () => current && setFontsReady((n) => n + 1),
      () => undefined
    )
    return () => {
      current = false
    }
  }, [font])

  // Every face the text uses is loaded, so the editor draws (and measures) it as it will be written.
  const docInUse = session?.doc
  useEffect(() => {
    if (!docInUse) return
    let current = true
    styledParagraphs(docInUse).then(
      () => current && setFontsReady((n) => n + 1),
      () => undefined
    )
    return () => {
      current = false
    }
  }, [docInUse, system])

  // A click anywhere outside the editor, a block or the edit panel finishes the edit.
  useEffect(() => {
    if (!session) return
    const onDown = (event: PointerEvent): void => {
      const target = event.target as Element | null
      if (target?.closest('[data-text-editor], [data-text-block], [data-edit-panel]')) return
      void commitText()
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [session])

  // The box grows with the text, so it always covers what it replaces.
  useLayoutEffect(() => {
    const element = editor.current
    if (element && element.offsetHeight !== boxHeight) setBoxHeight(element.offsetHeight)
  })
  // The editor lives as long as the block is being typed in.
  useEffect(() => {
    const host = editor.current
    const current = useTextEdit.getState().session
    if (!host || !current) return
    const base = baseStyle(current)
    lastDoc.current = current.doc
    const created = createEditor(host, current.doc, base, {
      onChange: (doc) => {
        lastDoc.current = doc
        useTextEdit.getState().update({ doc })
      },
      onCommit: () => void commitText(),
      onCancel: () => useTextEdit.getState().cancel(),
      onSelection: () => undefined
    })
    view.current = created
    created.focus()
    return () => {
      view.current = null
      destroyEditor(created)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.block])
  // Text that changed from outside the editor (a size dragged on the frame, which pages a header goes on) is put into it.
  useEffect(() => {
    const created = view.current
    if (!session || !created || session.doc === lastDoc.current) return
    lastDoc.current = session.doc
    replaceEditorDoc(created, session.doc, baseStyle(session))
  }, [session])

  if (!active || rotated || !pageSize) return null

  // The Text tool is used once: whatever it does, the Select tool is back.
  const endAdding = (): void => {
    if (adding) useWorkspace.getState().patchView(tabId, { tool: 'edit-text' })
  }
  const addPoint = (event: React.PointerEvent): { x: number; y: number } | null => {
    if (!layer.current) return null
    const point = layerPoint(layer.current, event.clientX, event.clientY, viewRotation)
    return { x: point.x / scale, y: point.y / scale }
  }
  const addDown = (event: React.PointerEvent): void => {
    if (busy || event.button !== 0) return
    const point = addPoint(event)
    if (!point) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setAddDrag({ from: point, to: point })
  }
  const addMove = (event: React.PointerEvent): void => {
    const point = addPoint(event)
    if (addDrag && point) setAddDrag({ ...addDrag, to: point })
  }
  const addUp = async (event: React.PointerEvent): Promise<void> => {
    const drag = addDrag
    setAddDrag(null)
    const point = addPoint(event)
    if (!drag || !point) return
    // What was being edited is written first (the click already counted as one outside it).
    if (!(await commitText())) return
    const dragged = Math.abs(point.x - drag.from.x) > 8
    const left = Math.min(drag.from.x, point.x)
    endAdding()
    // A drag sets the width, and the text starts at the top of the dragged area; a click starts it at the point.
    const y = dragged ? Math.min(drag.from.y, point.y) + 6 : drag.from.y
    useTextEdit.getState().beginNew(tabId, page, { x: left, y }, pageSize.width, dragged ? Math.abs(point.x - drag.from.x) : undefined)
  }

  const select = async (block: TextBlock): Promise<void> => {
    if (busy) return
    endAdding()
    const current = useTextEdit.getState().session
    if (current) {
      if (current.page === page && sameBlock(current.block, block)) return
      if (!(await commitText())) return
    }
    // The page may have been replaced by that edit; the block is still where it was unless the edit moved it.
    useTextEdit.getState().begin(tabId, page, block, editArea(block, blocks, pageSize.width))
  }

  const clampLeft = (left: number, width: number): number => Math.min(Math.max(left, 0), Math.max(0, pageSize.width - Math.min(width, 40)))
  const clampBaseline = (baseline: number): number => Math.min(Math.max(baseline, 4), pageSize.height)

  // --- Moving a block that is not selected yet: drag its outline.
  const applyPending = (): void => {
    const p = pending.current
    const s = useTextEdit.getState().session
    if (!p || !s || p.state !== 'moving') return
    useTextEdit.getState().update({ left: clampLeft(p.left + p.dx / scale, s.width), baseline: clampBaseline(p.baseline + p.dy / scale) })
  }
  // Shift or Ctrl on a block adds it to (or takes it out of) the selection of several things, instead of starting to type in it.
  const addToSelection = async (block: TextBlock): Promise<void> => {
    const had = useTextEdit.getState().session
    const keep = had && had.tabId === tabId && had.page === page ? had.block : null
    const before = docId
    if (!(await commitText())) return
    const unchanged = useWorkspace.getState().documents[tabId]?.engineId === before
    const here = useObjectEdit.getState().selection
    const base = here && here.tabId === tabId && here.page === page ? here : null
    if (keep && unchanged && !(base?.blocks ?? []).some((other) => sameBlock(other, keep))) selectItems(tabId, page, base?.objects ?? [], [...(base?.blocks ?? []), keep])
    toggleBlock(tabId, page, block)
  }
  const blockDown = (event: React.PointerEvent, block: TextBlock): void => {
    if (busy || event.button !== 0) return
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      event.preventDefault()
      void addToSelection(block)
      return
    }
    // One of several selected things: dragging it takes them all along; a click picks just it.
    if (chosen && chosen.objects.length + chosen.blocks.length > 1 && chosen.blocks.some((other) => sameBlock(other, block))) {
      event.preventDefault()
      const start = selectionBox(chosen.objects, chosen.blocks)
      if (start) {
        startGesture({
          tabId,
          page,
          scale,
          grip: 'move',
          startX: event.clientX,
          startY: event.clientY,
          start,
          objects: chosen.objects,
          blocks: chosen.blocks,
          pageSize,
          keepRatio: false,
          onClick: () => selectItems(tabId, page, [], [block])
        })
      }
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    pending.current = { block, x: event.clientX, y: event.clientY, dx: 0, dy: 0, state: 'pending', left: 0, baseline: 0 }
  }
  const blockMove = (event: React.PointerEvent, block: TextBlock): void => {
    const p = pending.current
    if (!p || p.block !== block) return
    p.dx = event.clientX - p.x
    p.dy = event.clientY - p.y
    if (p.state === 'pending' && Math.hypot(p.dx, p.dy) > DRAG_START) {
      p.state = 'starting'
      void select(block).then(() => {
        const s = useTextEdit.getState().session
        if (pending.current !== p || !s) return
        p.left = s.left
        p.baseline = s.baseline
        p.state = 'moving'
        applyPending()
      })
    } else if (p.state === 'moving') {
      applyPending()
    }
  }
  const blockUp = (block: TextBlock): void => {
    const p = pending.current
    pending.current = null
    // No drag: it was a click.
    if (p && p.block === block && p.state === 'pending') void select(block)
  }

  // --- Moving or resizing the selected block: its frame.
  const grip = (kind: Gesture, event: React.PointerEvent): void => {
    if (event.button !== 0 || !session) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    setActiveGrip(kind)
    // Changing the width or the size by hand fixes the frame where it is.
    let here = { left: session.left, width: session.width, baseline: session.baseline }
    if (session.autoWidth && vis && kind !== 'move' && kind !== 'rotate') {
      const [dx, dy] = turn(vis.offset, 0, session.angle)
      here = { left: session.left + dx, width: vis.width, baseline: session.baseline + dy }
      useTextEdit.getState().update({ ...here, autoWidth: false })
    }
    gesture.current = {
      kind,
      x: event.clientX,
      y: event.clientY,
      left: here.left,
      width: here.width,
      baseline: here.baseline,
      size: session.size,
      angle: session.angle,
      height: boxHeight / scale,
      offset: baselineOffset,
      // Turning is about the middle of the text as it shows (a short line in a wide box turns about itself, not about the box).
      centre: textCentre()
    }
    if (kind === 'rotate') {
      const bounds = layer.current?.getBoundingClientRect()
      const g = gesture.current
      if (bounds && g) {
        const rel = { x: g.centre, y: g.height / 2 - g.offset }
        const [cx, cy] = turn(rel.x, rel.y, g.angle)
        const centreX = bounds.left + (g.left + cx) * scale
        const centreY = bounds.top + (g.baseline + cy) * scale
        const distance = Math.hypot(event.clientX - centreX, event.clientY - centreY)
        // The turning starts from where the knob was grabbed, and goes slower the nearer the knob is to the middle (a short text box), so the knob does not run away from the pointer.
        g.turn = { cx: centreX, cy: centreY, from: Math.atan2(event.clientY - centreY, event.clientX - centreX), gain: Math.min(1, distance / 120) }
      }
    }
  }
  const gripMove = (event: React.PointerEvent): void => {
    const g = gesture.current
    if (!g) return
    const dx = (event.clientX - g.x) / scale
    const dy = (event.clientY - g.y) / scale
    const update = useTextEdit.getState().update
    // The drag measured along the text's own directions.
    const [along, across] = turn(dx, dy, -g.angle)
    if (g.kind === 'move') {
      update(g.angle === 0 ? { left: clampLeft(g.left + dx, g.width), baseline: clampBaseline(g.baseline + dy) } : { left: g.left + dx, baseline: g.baseline + dy })
    } else if (g.kind === 'east') {
      update({ width: Math.max(g.width + along, MIN_WIDTH) })
    } else if (g.kind === 'west') {
      const shift = Math.min(along, g.width - MIN_WIDTH)
      const [sx, sy] = turn(shift, 0, g.angle)
      update({ left: g.left + sx, baseline: g.baseline + sy, width: g.width - shift })
    } else if (g.kind === 'rotate') {
      // The text turns about the middle of its box, so the box stays where it is as the angle changes.
      const rel = { x: g.centre, y: g.height / 2 - g.offset }
      const [cx, cy] = turn(rel.x, rel.y, g.angle)
      const centre = { x: g.left + cx, y: g.baseline + cy }
      // How far the pointer has gone round the middle since the knob was grabbed, scaled down for a short box, added to the angle the text had.
      const t = g.turn
      let angle = g.angle
      if (t) {
        let sweep = ((Math.atan2(event.clientY - t.cy, event.clientX - t.cx) - t.from) * 180) / Math.PI
        if (sweep > 180) sweep -= 360
        else if (sweep < -180) sweep += 360
        angle = g.angle + sweep * t.gain
      }
      // Whole degrees; with Shift (or within 3° of one) in steps of 15°.
      const step = Math.round(angle / 15) * 15
      angle = event.shiftKey || Math.abs(angle - step) < 3 ? step : Math.round(angle)
      angle = ((((angle + 180) % 360) + 360) % 360) - 180
      const [rx, ry] = turn(rel.x, rel.y, angle)
      update({ angle, left: centre.x - rx, baseline: centre.y - ry })
    } else {
      // A corner scales the text (its size and its width together) about the opposite corner; the top and bottom handles do the same about the middle of the opposite edge.
      const east = g.kind === 'ne' || g.kind === 'se' ? 1 : g.kind === 'nw' || g.kind === 'sw' ? -1 : 0
      const south = g.kind === 'sw' || g.kind === 'se' || g.kind === 's' ? 1 : -1
      const fx = east === 0 ? 1 : (g.width + east * along) / g.width
      const fy = (g.height + south * across) / g.height
      let factor = east === 0 || Math.abs(fy - 1) > Math.abs(fx - 1) ? fy : fx
      factor = Math.min(Math.max(factor, MIN_WIDTH / g.width, MIN_SIZE / g.size), MAX_SIZE / g.size)
      const size = Math.round(g.size * factor * 10) / 10
      factor = size / g.size
      // The corner that stays put, before and after, relative to the first line's start; the start moves to keep it where it was.
      // The text stays on the page: a box that would run off it is kept to the page's edge (the size still follows the drag).
      const room = g.angle !== 0 ? Infinity : east > 0 ? pageSize.width - g.left : east < 0 ? g.left + g.width : pageSize.width
      const width = Math.min(g.width * factor, Math.max(room, MIN_WIDTH))
      const cornerX = east > 0 ? 0 : east < 0 ? g.width : g.width / 2
      const newCornerX = east > 0 ? 0 : east < 0 ? width : width / 2
      const cornerY = south > 0 ? -g.offset : g.height - g.offset
      const [mx, my] = turn(cornerX - newCornerX, cornerY - cornerY * factor, g.angle)
      update({ size, width, left: g.left + mx, baseline: g.baseline + my })
    }
  }
  const gripUp = (): void => {
    gesture.current = null
    setActiveGrip(null)
  }
  const gripProps = (kind: Gesture): React.HTMLAttributes<HTMLDivElement> => ({
    onPointerDown: (event) => grip(kind, event),
    onPointerMove: gripMove,
    onPointerUp: gripUp,
    onPointerCancel: gripUp
  })

  // The knob and the turn are about the middle of the frame, which for a line of text is the middle of the text.
  const textCentre = (): number => (vis ? vis.offset + vis.width / 2 : session ? session.width / 2 : 0)
  // A line of text is framed at the width of the text (so the turning knob is over the middle of the frame); the room it has to grow
  // into is the editing area, which is only used when the text is laid out. Setting a width by hand ends this.
  const vis = ((): { offset: number; width: number } | null => {
    if (!session || !font || !session.autoWidth) return null
    const { lines } = layoutRuns(styledNow(session.doc), { left: 0, width: session.width, align: session.align, ratio: session.lineSpacing, baseline: 0, hscale: session.hscale, spaceAfter: session.paragraphSpacing, emptySize: session.size })
    if (lines.length === 0 || lines.every((line) => line.text === '')) return { offset: 0, width: Math.min(MIN_WIDTH, session.width) }
    const left = Math.min(...lines.map((line) => line.x))
    const right = Math.max(...lines.map((line) => line.x + line.width))
    // A little room on the right so the last letter never wraps for want of a pixel.
    return { offset: left, width: Math.max(right - left + 3, Math.min(MIN_WIDTH, session.width)) }
  })()
  const metrics = font ? fontMetrics(font) : { ascent: 0.9, descent: 0.2 }
  // The first line is as tall as the largest letter on it; its baseline sits that far (less the descent's share) below the frame's top.
  const lead = session ? Math.max(session.size, ...(session.doc[0]?.runs.map((run) => run.size) ?? [])) : 0
  const lineBox = session ? session.lineSpacing * lead : 0
  const baselineOffset = session ? (lineBox - (metrics.ascent + metrics.descent) * lead) / 2 + metrics.ascent * lead : 0
  // The right-click menu of the text box: what can be done to the selected text, and a link over the box.
  const act = (command: 'cut' | 'copy' | 'delete'): void => {
    setMenu(null)
    setTimeout(() => {
      view.current?.focus()
      document.execCommand(command)
    })
  }
  const selectAllText = (): void => {
    setMenu(null)
    setTimeout(() => {
      if (view.current) selectEverything(view.current)
    })
  }
  const frame = session ? { left: (session.left + (vis?.offset ?? 0)) * scale, top: (session.baseline - baselineOffset) * scale, width: (vis?.width ?? session.width) * scale, height: boxHeight } : null
  const selBox = frame ? { left: frame.left - FRAME_PAD_X, top: frame.top - FRAME_PAD_Y, width: frame.width + FRAME_PAD_X * 2, height: frame.height + FRAME_PAD_Y * 2 } : null
  const rotatePlace: 'bottom' | 'top' = (() => {
    if (!session || !selBox) return 'bottom'
    const localLeft = (vis?.offset ?? 0) - FRAME_PAD_X / scale
    const localTop = -baselineOffset - FRAME_PAD_Y / scale
    const localW = (vis?.width ?? session.width) + (FRAME_PAD_X * 2) / scale
    const localH = boxHeight / scale + (FRAME_PAD_Y * 2) / scale
    const [, bottomDy] = turn(localLeft + localW / 2, localTop + localH, session.angle)
    return rotatePlacement(session.baseline + bottomDy, pageSize.height, scale)
  })()

  return (
    <div className={styles.layer} ref={layer}>
      {adding && <div className={styles.addSurface} data-text-add onPointerDown={addDown} onPointerMove={addMove} onPointerUp={(event) => void addUp(event)} />}
      {addDrag && Math.abs(addDrag.to.x - addDrag.from.x) > 8 && (
        <div
          className={styles.addBand}
          style={{ left: Math.min(addDrag.from.x, addDrag.to.x) * scale, top: Math.min(addDrag.from.y, addDrag.to.y) * scale, width: Math.abs(addDrag.to.x - addDrag.from.x) * scale, height: Math.max(Math.abs(addDrag.to.y - addDrag.from.y) * scale, 20) }}
        />
      )}
      {blocks.map((block, index) => {
        const isEditing = !!session && sameBlock(session.block, block)
        const isChosen = !!chosen?.blocks.some((other) => sameBlock(other, block))
        const blockW = block.width * scale + 6
        const blockH = block.height * scale + 6
        const compact = isCompactFrame(blockW, blockH) ? 'folio-sel-frame--compact' : ''
        return (
          <div
            key={index}
            data-text-block
            className={`${styles.block} ${isEditing ? '' : isChosen ? `folio-sel-frame ${compact}` : `folio-sel-rest ${compact}`}`}
            title="Click to edit, or drag to move"
            style={{
              left: block.x * scale - 3,
              top: block.y * scale - 3,
              width: blockW,
              height: blockH,
              ...(isEditing ? { pointerEvents: 'none' } : {}),
              ...turnedAbout(block, scale, 3)
            }}
            onPointerDown={(event) => blockDown(event, block)}
            onPointerMove={(event) => blockMove(event, block)}
            onPointerUp={() => blockUp(block)}
          />
        )
      })}
      {session && font && frame && selBox && (
        <>
          {!session.isNew && (
          <div
            className={styles.cover}
            style={{ left: session.block.x * scale - 3, top: session.block.y * scale - 3, width: session.block.width * scale + 6, height: session.block.height * scale + 6, backgroundColor: paper ?? 'white', ...turnedAbout(session.block, scale, 3) }}
          />
          )}
          <div
            ref={editor}
            data-text-editor
            className={`${styles.editor} pm-host`}
            aria-busy={busy}
            style={
              {
                left: frame.left,
                top: frame.top,
                width: (frame.width + 1) / session.hscale,
                '--pdf-scale': scale,
                '--para-gap': session.paragraphSpacing,
                fontFamily: font.css,
                fontWeight: font.weight,
                fontStyle: font.style,
                fontSize: session.size * scale,
                lineHeight: session.lineSpacing,
                color: hex(session.color),
                textAlign: session.align,
                textAlignLast: session.align === 'justify' ? 'left' : undefined,
                pointerEvents: busy ? 'none' : 'auto',
                // Turned about the first line's start, which is where the text is anchored.
                ...(session.angle !== 0 || session.hscale !== 1
                  ? { transform: `${session.angle !== 0 ? `rotate(${session.angle}deg) ` : ''}${session.hscale !== 1 ? `scaleX(${session.hscale})` : ''}`, transformOrigin: `0px ${baselineOffset * scale}px` }
                  : {})
              } as React.CSSProperties
            }
            onContextMenu={(event) => {
              event.preventDefault()
              event.stopPropagation()
              setMenu({ x: event.clientX, y: event.clientY, hasSelection: !!view.current && !view.current.state.selection.empty })
            }}
            onKeyDown={(event) => event.stopPropagation()}
          />
          {menu && (
            <Menu
              open
              onOpenChange={(_event, data) => {
                if (!data.open) setMenu(null)
              }}
              positioning={pointMenu(menu.x, menu.y)}
            >
              {/* data-text-editor keeps a click on the menu from counting as a click outside the edit. */}
              <MenuPopover data-text-editor>
                <MenuList>
                  <MenuItem disabled={!menu.hasSelection} onClick={() => act('cut')}>
                    Cut
                  </MenuItem>
                  <MenuItem disabled={!menu.hasSelection} onClick={() => act('copy')}>
                    Copy
                  </MenuItem>
                  <MenuItem disabled={!menu.hasSelection} onClick={() => act('delete')}>
                    Delete
                  </MenuItem>
                  <MenuDivider />
                  <MenuItem onClick={selectAllText}>Select all</MenuItem>
                  <MenuDivider />
                  <MenuItem
                    onClick={() => {
                      setMenu(null)
                      askForLink({ tabId, page, rect: { x: session.left + (vis?.offset ?? 0), y: session.baseline - baselineOffset, width: vis?.width ?? session.width, height: boxHeight / scale }, commitFirst: true })
                    }}
                  >
                    Create link…
                  </MenuItem>
                </MenuList>
              </MenuPopover>
            </Menu>
          )}
          {/* The single padded frame, turned with the text: its edges move the block, the side pills change its width (the text re-wraps), the corner dots scale the text, and the floating button turns it. */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: 0,
              height: 0,
              ...(session.angle !== 0 ? { transform: `rotate(${session.angle}deg)`, transformOrigin: `${session.left * scale}px ${session.baseline * scale}px` } : {})
            }}
          >
            <div
              className={`folio-sel-frame${isCompactFrame(selBox.width, selBox.height) ? ' folio-sel-frame--compact' : ''}`}
              style={{ position: 'absolute', left: selBox.left, top: selBox.top, width: selBox.width, height: selBox.height, pointerEvents: 'none', zIndex: 25 }}
            />
            <div data-text-editor className={styles.grip} title="Drag to move" style={{ cursor: 'move', left: selBox.left - BAND, top: selBox.top - BAND, width: selBox.width + 2 * BAND, height: BAND }} {...gripProps('move')} />
            <div data-text-editor className={styles.grip} title="Drag to move" style={{ cursor: 'move', left: selBox.left - BAND, top: selBox.top + selBox.height, width: selBox.width + 2 * BAND, height: BAND }} {...gripProps('move')} />
            <div data-text-editor className={styles.grip} title="Drag to move" style={{ cursor: 'move', left: selBox.left - BAND, top: selBox.top, width: BAND, height: selBox.height }} {...gripProps('move')} />
            <div data-text-editor className={styles.grip} title="Drag to move" style={{ cursor: 'move', left: selBox.left + selBox.width, top: selBox.top, width: BAND, height: selBox.height }} {...gripProps('move')} />
            {(['west', 'east'] as const).map((side) => {
              const display = gripDisplay(side, selBox.width, selBox.height, { text: true })
              if (!display.visible) return null
              return (
                <Handle
                  key={side}
                  data-text-editor
                  variant="edge-x"
                  compact={display.compact}
                  dragging={activeGrip === side}
                  title="Drag to resize width"
                  cursor={rotatedResizeCursor(side, session.angle)}
                  style={handleCenter(side === 'west' ? selBox.left : selBox.left + selBox.width, selBox.top + selBox.height / 2)}
                  {...gripProps(side)}
                />
              )
            })}
            {(['n', 's'] as const).map((side) => {
              const display = gripDisplay(side, selBox.width, selBox.height, { text: true })
              if (!display.visible) return null
              return (
                <Handle
                  key={side}
                  data-text-editor
                  variant="edge-y"
                  compact={display.compact}
                  dragging={activeGrip === side}
                  title="Drag to resize the text"
                  cursor={rotatedResizeCursor(side, session.angle)}
                  style={handleCenter(selBox.left + selBox.width / 2, side === 'n' ? selBox.top : selBox.top + selBox.height)}
                  {...gripProps(side)}
                />
              )
            })}
            {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
              const display = gripDisplay(corner, selBox.width, selBox.height, { text: true })
              return (
                <Handle
                  key={corner}
                  data-text-editor
                  data-corner={corner}
                  variant={handleVariant(corner)}
                  compact={display.compact}
                  dragging={activeGrip === corner}
                  title="Drag to resize the text"
                  cursor={rotatedResizeCursor(corner, session.angle)}
                  style={handleCenter(corner.endsWith('w') ? selBox.left : selBox.left + selBox.width, corner.startsWith('n') ? selBox.top : selBox.top + selBox.height)}
                  {...gripProps(corner)}
                />
              )
            })}
            <RotateHandle
              data-text-editor
              data-rotate
              placement={rotatePlace}
              angle={session.angle}
              dragging={activeGrip === 'rotate'}
              style={{
                left: selBox.left + selBox.width / 2 - ROTATE_SIZE / 2,
                top: rotatePlace === 'top' ? selBox.top - ROTATE_GAP - ROTATE_SIZE : selBox.top + selBox.height + ROTATE_GAP,
                marginLeft: 0
              }}
              {...gripProps('rotate')}
            />
          </div>
        </>
      )}
    </div>
  )
}
