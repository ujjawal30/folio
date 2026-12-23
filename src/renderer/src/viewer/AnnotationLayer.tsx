import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, makeStyles, mergeClasses, Textarea, tokens } from '@fluentui/react-components'
import { PdfAnnotationName, PdfAnnotationSubtype, type Position, type Rect } from '@embedpdf/models'
import type { PdfAnnotationObject } from '../engine/types'
import {
  addAnnotation,
  addAnnotations,
  changeAnnotation,
  changeAnnotations,
  deleteAnnotation,
  editAnnotation,
  selectAnnotation
} from '../store/edits'
import { useMarkup } from '../store/markup'
import { useWorkspace } from '../store/workspace'
import { freeText, ink, lineAnnotation, measurementAnnotations, lineBounds, noteAnnotation, rect, redactMark, renderStamp, reshapeAnnotation, shape, stampAnnotation } from './annotationFactory'
import { isMeasurement, isMovable, isResizable, keepsAspect, measurementLabels, withContents } from './annotationStyle'
import { HANDLES, MIN_SIZE, handleCursor, handlePosition, layerPoint, normalise, ortho, resized, type Handle as HandleName } from './geometry'
import { gripDisplay, Handle, handleCenter, handleVariant, isCompactFrame } from './Handle'
import { createField, DEFAULT_SIZE, FORM_TOOLS } from '../store/formauthor'
import {
  formatNumber,
  isValidScale,
  lengthPerPoint,
  pathLength,
  readMeasurement,
  useMeasure,
  type MeasureKind
} from '../store/measure'
import { finishPickingArea } from '../store/signing'
import {
  DRAG_TOOLS,
  POLY_TOOLS,
  needsPageSurface,
  useRedactSettings,
  useStampChoice,
  useToolStyles,
  type ToolId
} from './markupTools'
import { SelectionBar } from './SelectionBar'
import { addFillMark, addFillText, addSignaturePicture, markShapes } from '../store/fillsign'
import { GhostPicture, GhostShapes, GhostText, useGhosts } from './ghosts'
import { activeSignature, useSignatures, type SignatureKind } from './signatures'

const useStyles = makeStyles({
  layer: { position: 'absolute', inset: 0 },
  surface: { cursor: 'crosshair', touchAction: 'none' },
  box: {
    position: 'absolute',
    boxSizing: 'border-box',
    cursor: 'pointer',
    borderRadius: '6px'
  },
  boxHover: {
    ':hover': {
      boxShadow: `0 0 0 1px rgba(255, 255, 255, 0.7), inset 0 0 0 1px color-mix(in srgb, var(--colorBrandStroke1) 76%, transparent)`,
      backgroundColor: 'color-mix(in srgb, var(--colorBrandStroke1) 4%, transparent)'
    }
  },
  // The move cursor shows over the box that is selected (the thing that will move when dragged).
  boxMovable: { cursor: 'move' },
  draft: { position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' },
  mark: {
    position: 'absolute',
    boxSizing: 'border-box',
    pointerEvents: 'none',
    border: '1.5px solid #E81123',
    backgroundColor: 'rgba(232, 17, 35, 0.14)',
    color: '#C50F1F',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    fontFamily: 'Arial, "Segoe UI", sans-serif',
    whiteSpace: 'nowrap'
  },
  editor: {
    position: 'absolute',
    zIndex: 25,
    pointerEvents: 'auto',
    boxSizing: 'border-box',
    margin: 0,
    padding: '1px 2px',
    resize: 'none',
    overflow: 'hidden',
    border: 'none',
    borderRadius: '2px',
    outline: `1.5px dashed ${tokens.colorBrandStroke1}`,
    outlineOffset: '2px',
    boxShadow: '0 0 0 2px rgba(255, 255, 255, 0.65)',
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    fontFamily: 'Arial, "Segoe UI", sans-serif',
    lineHeight: 1.2,
    // The box grows with what is typed.
    fieldSizing: 'content'
  },
  popover: {
    position: 'absolute',
    zIndex: 30,
    pointerEvents: 'auto',
    width: '260px',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    boxShadow: tokens.shadow16
  },
  popoverActions: { display: 'flex', justifyContent: 'space-between' }
})


type Draft =
  | { kind: 'ink'; points: Position[] }
  | { kind: 'box'; tool: ToolId; from: Position; to: Position }
  | { kind: 'line'; tool: ToolId; from: Position; to: Position }
  | { kind: 'poly'; tool: ToolId; points: Position[]; cursor: Position }

interface Drag {
  id: string
  /** A side or corner of the box, 'start' or 'end' for the end of a line, or 'move'. */
  handle: 'move' | HandleName | 'start' | 'end'
  start: Position
  original: Rect
  current: Rect
  /** For a line: where its two ends are (as dragged). */
  ends?: { start: Position; end: Position }
}

/** Shapes that are lines and nothing else (an unfilled box, a circle, a drawing, a line, an outline): only their lines pick them up. */
const EDGE_TYPES = new Set<PdfAnnotationSubtype>([
  PdfAnnotationSubtype.SQUARE,
  PdfAnnotationSubtype.CIRCLE,
  PdfAnnotationSubtype.INK,
  PdfAnnotationSubtype.LINE,
  PdfAnnotationSubtype.POLYGON,
  PdfAnnotationSubtype.POLYLINE
])

interface Loose {
  color?: string
  strokeWidth?: number
  inkList?: { points: Position[] }[]
  linePoints?: { start: Position; end: Position }
  vertices?: Position[]
}

const isEdgeShape = (annotation: PdfAnnotationObject): boolean => EDGE_TYPES.has(annotation.type)

/**
 * The lines of a shape, drawn invisible and wide enough to point at, over the box the shape sits in (in pixels from the box's
 * corner). They take the pointer on their stroke only, so the page under the middle of a shape stays usable; a shape that is
 * filled is also picked up by what is inside it. The drawing is stretched with the box while it is being resized.
 */
function EdgeShapes({
  annotation,
  scale,
  selected,
  hovered,
  area,
  handlers
}: {
  annotation: PdfAnnotationObject
  scale: number
  selected: boolean
  hovered?: boolean
  area: Rect
  handlers: React.SVGProps<SVGElement>
}): React.JSX.Element {
  const loose = annotation as unknown as Loose
  const origin = annotation.rect.origin
  const width = annotation.rect.size.width * scale
  const height = annotation.rect.size.height * scale
  const at = (point: Position): string => `${(point.x - origin.x) * scale},${(point.y - origin.y) * scale}`
  const filled = !!loose.color && loose.color !== 'transparent'
  const common = {
    ...handlers,
    fill: 'none',
    stroke: 'transparent',
    strokeWidth: Math.max(10, (loose.strokeWidth ?? 2) * scale + 8),
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    vectorEffect: 'non-scaling-stroke' as const,
    pointerEvents: filled ? ('all' as const) : ('stroke' as const),
    style: { cursor: selected ? 'move' : 'pointer' }
  } as React.SVGProps<SVGElement>
  let shapes: React.ReactNode
  let lineHover: React.ReactNode = null
  switch (annotation.type) {
    case PdfAnnotationSubtype.CIRCLE:
      shapes = <ellipse {...(common as React.SVGProps<SVGEllipseElement>)} cx={width / 2} cy={height / 2} rx={width / 2} ry={height / 2} />
      break
    case PdfAnnotationSubtype.INK:
      shapes = (loose.inkList ?? []).map((stroke, index) => <polyline key={index} {...(common as React.SVGProps<SVGPolylineElement>)} points={stroke.points.map(at).join(' ')} />)
      break
    case PdfAnnotationSubtype.LINE:
      if (loose.linePoints) {
        const pts = [loose.linePoints.start, loose.linePoints.end].map(at).join(' ')
        if (hovered && !selected) {
          lineHover = (
            <polyline
              points={pts}
              fill="none"
              stroke="color-mix(in srgb, var(--colorBrandStroke1) 34%, transparent)"
              strokeWidth={Math.max(6, (loose.strokeWidth ?? 2) * scale + 5)}
              strokeLinecap="round"
              pointerEvents="none"
            />
          )
        }
        shapes = <polyline {...(common as React.SVGProps<SVGPolylineElement>)} points={pts} />
      } else shapes = null
      break
    case PdfAnnotationSubtype.POLYGON:
      shapes = <polygon {...(common as React.SVGProps<SVGPolygonElement>)} points={(loose.vertices ?? []).map(at).join(' ')} />
      break
    case PdfAnnotationSubtype.POLYLINE:
      shapes = <polyline {...(common as React.SVGProps<SVGPolylineElement>)} points={(loose.vertices ?? []).map(at).join(' ')} />
      break
    default:
      shapes = <rect {...(common as React.SVGProps<SVGRectElement>)} x={0} y={0} width={width} height={height} />
  }
  return (
    <svg
      viewBox={`0 0 ${Math.max(width, 1)} ${Math.max(height, 1)}`}
      preserveAspectRatio="none"
      style={{ position: 'absolute', left: 0, top: 0, width: area.size.width * scale, height: area.size.height * scale, overflow: 'visible', pointerEvents: 'none' }}
    >
      {lineHover}
      {shapes}
    </svg>
  )
}

interface NewText {
  tool: ToolId
  area: Rect
  initial: string
}

const DEFAULT_TEXT_WIDTH = 180

/** The areas a redaction mark covers. */
function markAreas(mark: PdfAnnotationObject): Rect[] {
  const segments = (mark as unknown as { segmentRects?: Rect[] }).segmentRects
  return segments && segments.length > 0 ? segments : [mark.rect]
}





interface AnnotationLayerProps {
  tabId: string
  page: number
  /** CSS pixels per PDF point. */
  scale: number
}

/** Draws, selects, moves and edits annotations on one page. */
export function AnnotationLayer({ tabId, page, scale }: AnnotationLayerProps): React.JSX.Element | null {
  const styles = useStyles()
  const view = useWorkspace((s) => s.views[tabId])
  const patchView = useWorkspace((s) => s.patchView)
  // Only this page's annotations and the selection, so a change on another page, or to the history, leaves this page alone.
  const pageAnnotations = useMarkup((s) => s.docs[tabId]?.pages[page]?.annotations)
  const selectedId = useMarkup((s) => s.docs[tabId]?.selectedId ?? null)
  const editingId = useMarkup((s) => s.docs[tabId]?.editingId ?? null)
  // Only the style of the tool in hand: choosing a colour for another tool, or on another page's layer, does not redraw this one.
  const armedTool: ToolId = (view?.mode ?? 'view') === 'view' ? 'select' : (view?.tool ?? 'select')
  const style = useToolStyles((s) => s.styles[armedTool])
  const stampName = useStampChoice((s) => s.stamp)
  const redactSettings = useRedactSettings((s) => s.settings)
  const openSignatureDialog = useSignatures((s) => s.openDialog)
  const measureScale = useMeasure((s) => s.scale)

  const layerRef = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const draftRef = useRef<Draft | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const [newText, setNewText] = useState<NewText | null>(null)
  // The outline-only shape the pointer is over (they are picked up by their lines, not by the space inside them).
  const [hoverId, setHoverId] = useState<string | null>(null)
  // What was just committed stays on screen, drawn as it was, until the page that contains it has been drawn.
  const { ghosts, hold } = useGhosts(tabId, page)

  const annotations = useMemo(() => pageAnnotations ?? [], [pageAnnotations])
  const redactions = useMemo(() => annotations.filter((a) => a.type === PdfAnnotationSubtype.REDACT), [annotations])

  const mode = view?.mode ?? 'view'
  const tool: ToolId = mode === 'view' ? 'select' : (view?.tool ?? 'select')
  const interactive = mode !== 'view'
  const surface = interactive && needsPageSurface(tool)
  // With the Select tool, drawings, stamps, notes and measurements can be clicked, moved and resized in normal viewing too.
  const hitBoxes = tool === 'select'

  // A click away from the selected annotation (and the bar, boxes and Inspector panel that belong to it) puts the selection away.
  useEffect(() => {
    if (!selectedId) return
    const onDown = (event: PointerEvent): void => {
      // The Inspector shows this annotation's own properties, so a click in it is a click on the annotation, not away from it.
      if ((event.target as Element | null)?.closest('[data-annotation-ui], [data-frame="inspector"]')) return
      useMarkup.getState().patch(tabId, { selectedId: null })
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [selectedId, tabId])

  // Leaving a tool abandons whatever was half drawn.
  useEffect(() => {
    draftRef.current = null
    setDraft(null)
    setNewText(null)
  }, [tool, mode])

  // Enter finishes an outline being clicked out, Backspace takes back its last corner and Escape drops it.
  const polyActive = draft?.kind === 'poly'
  const finishPolyRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    if (!polyActive) return
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target
      if (target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      const current = draftRef.current
      if (current?.kind !== 'poly') return
      if (event.key === 'Enter') finishPolyRef.current()
      else if (event.key === 'Escape') {
        draftRef.current = null
        setDraft(null)
      } else if (event.key === 'Backspace') {
        const points = current.points.slice(0, -1)
        const next = points.length > 0 ? { ...current, points } : null
        draftRef.current = next
        setDraft(next)
      } else return
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [polyActive])

  if (!view) return null

  const toPoint = (event: { clientX: number; clientY: number }): Position => {
    const point = layerPoint(layerRef.current!, event.clientX, event.clientY, view?.viewRotation ?? 0)
    return { x: point.x / scale, y: point.y / scale }
  }
  // A pinned palette tool stays selected after placing something. Otherwise the tool is put away, and what is left on the right depends on
  // what was placed: a signature or initials leave the Sign panel as it was (to pick or add another), a Fill mark has nothing to customize so the
  // panel goes, and a comment or drawing is selected, so the Inspector opens on it (and goes when it is let go).
  const finishTool = (): void => {
    const current = useWorkspace.getState().views[tabId]
    if (!current || current.pinTool) return
    if (current.mode === 'fillsign') {
      if (current.tool === 'fs-signature' || current.tool === 'fs-initials') patchView(tabId, { tool: 'select', openForm: current.tool })
      else patchView(tabId, { mode: 'view', tool: 'select' })
    } else if (current.mode === 'comment') {
      const placed = !!useMarkup.getState().docs[tabId]?.selectedId
      patchView(tabId, { mode: 'view', tool: 'select', ...(placed ? { inspectorOpen: true, inspectSelection: true } : {}) })
    } else patchView(tabId, { tool: 'select' })
  }
  const setDraftBoth = (next: Draft | null): void => {
    draftRef.current = next
    setDraft(next)
  }

  const placeStamp = async (at: Position): Promise<void> => {
    try {
      const image = await renderStamp(stampName)
      const width = 160
      const height = (width * image.height) / image.width
      const annotation = stampAnnotation(page, rect(at.x - width / 2, at.y - height / 2, width, height), PdfAnnotationName.Draft)
      const url = URL.createObjectURL(new Blob([image.data], { type: 'image/png' }))
      const work = addAnnotation(tabId, page, annotation, { data: image.data })
      hold(<GhostPicture src={url} left={annotation.rect.origin.x * scale} top={annotation.rect.origin.y * scale} width={width * scale} height={height * scale} />, work, () => URL.revokeObjectURL(url))
      await work
      finishTool()
    } catch (error) {
      const detail = (error instanceof Error ? error.message : String(error)).replace(/^Error:\s*/, '')
      useWorkspace.getState().notify('error', `Couldn’t add the stamp. Try again. (${detail})`)
    }
  }

  const placeSignature = async (at: Position, kind: SignatureKind = 'signature'): Promise<void> => {
    const signature = activeSignature(kind)
    if (!signature) {
      openSignatureDialog(true, kind)
      return
    }
    // Initials are set smaller than a signature.
    const width = kind === 'initials' ? 60 : 150
    const height = (width * signature.height) / signature.width
    const annotation = stampAnnotation(page, rect(at.x - width / 2, at.y - height / 2, width, height))
    const work = addSignaturePicture(
      tabId,
      page,
      { x: annotation.rect.origin.x, y: annotation.rect.origin.y, width: annotation.rect.size.width, height: annotation.rect.size.height },
      signature.dataUrl,
      kind === 'initials' ? 'Add initials' : 'Add signature'
    )
    hold(<GhostPicture src={signature.dataUrl} left={annotation.rect.origin.x * scale} top={annotation.rect.origin.y * scale} width={width * scale} height={height * scale} />, work)
    await work
    finishTool()
  }

  const clickTool = (point: Position): void => {
    switch (tool) {
      case 'note':
        void addAnnotation(tabId, page, noteAnnotation(page, point, style)).then((id) => {
          if (id) editAnnotation(tabId, id)
          finishTool()
        })
        break
      case 'fs-check':
      case 'fs-cross':
      case 'fs-dot':
      case 'fs-rect':
      case 'fs-line':
        {
          // Page content, not comments: drawn into the page itself.
          const work = addFillMark(tabId, page, tool, point, style)
          hold(<GhostShapes shapes={markShapes(tool, point, style)} scale={scale} />, work)
          void work.then(finishTool)
        }
        break
      case 'fs-text':
      case 'fs-date':
        setNewText({
          tool,
          area: rect(point.x, point.y - style.fontSize / 2, DEFAULT_TEXT_WIDTH, style.fontSize * 1.4),
          initial: tool === 'fs-date' ? new Date().toLocaleDateString() : ''
        })
        break
      case 'stamp':
        void placeStamp(point)
        break
      case 'fs-initials':
        void placeSignature(point, 'initials').catch((error: unknown) => {
          const detail = (error instanceof Error ? error.message : String(error)).replace(/^Error:\s*/, '')
          useWorkspace.getState().notify('error', `Couldn’t add your initials. Try again. (${detail})`)
        })
        break
      case 'fs-signature':
        void placeSignature(point).catch((error: unknown) => {
          const detail = (error instanceof Error ? error.message : String(error)).replace(/^Error:\s*/, '')
          useWorkspace.getState().notify('error', `Couldn’t add your signature. Try again. (${detail})`)
        })
        break
    }
  }

  const onSurfaceDown = (event: React.PointerEvent): void => {
    if (event.button !== 0 || event.target !== layerRef.current) return
    // A click away from text being typed finishes that text; it does not start another.
    if (newText) {
      event.preventDefault()
      ;(document.activeElement as HTMLElement | null)?.blur()
      return
    }
    event.preventDefault()
    const point = toPoint(event)
    layerRef.current!.setPointerCapture(event.pointerId)
    if (tool === 'pen') setDraftBoth({ kind: 'ink', points: [point] })
    else if (POLY_TOOLS.includes(tool)) {
      // Each press adds a corner; the outline is finished with a double-click or Enter.
      const current = draftRef.current
      if (current?.kind === 'poly') {
        const last = current.points[current.points.length - 1]
        const corner = event.shiftKey ? ortho(last, point) : point
        setDraftBoth({ ...current, points: [...current.points, corner], cursor: corner })
      } else setDraftBoth({ kind: 'poly', tool, points: [point], cursor: point })
    } else if (DRAG_TOOLS.includes(tool) && tool !== 'line' && tool !== 'arrow' && !tool.startsWith('measure-')) {
      setDraftBoth({ kind: 'box', tool, from: point, to: point })
    } else if (tool === 'line' || tool === 'arrow' || tool.startsWith('measure-')) setDraftBoth({ kind: 'line', tool, from: point, to: point })
    else clickTool(point)
  }

  const onSurfaceMove = (event: React.PointerEvent): void => {
    const current = draftRef.current
    if (!current) return
    const point = toPoint(event)
    if (current.kind === 'ink') {
      const last = current.points[current.points.length - 1]
      if (Math.hypot(point.x - last.x, point.y - last.y) >= 0.75) {
        setDraftBoth({ ...current, points: [...current.points, point] })
      }
    } else if (current.kind === 'poly') {
      const last = current.points[current.points.length - 1]
      setDraftBoth({ ...current, cursor: event.shiftKey ? ortho(last, point) : point })
    } else if (current.kind === 'line') {
      setDraftBoth({ ...current, to: event.shiftKey ? ortho(current.from, point) : point })
    } else {
      setDraftBoth({ ...current, to: point })
    }
  }

  const addMeasurement = (kind: MeasureKind, points: Position[]): Promise<unknown> => {
    const scale = useMeasure.getState().scale
    if (!isValidScale(scale)) {
      useWorkspace.getState().notify('error', 'Enter a scale greater than zero, then try measuring again.')
      return Promise.resolve()
    }
    const { shape, label } = measurementAnnotations(kind, page, points, scale, style)
    return addAnnotations(
      tabId,
      [
        { page, annotation: shape },
        { page, annotation: label }
      ],
      'Add measurement'
    )
  }

  const finishPoly = (): void => {
    const current = draftRef.current
    if (current?.kind !== 'poly') return
    // A double-click presses the last corner twice, and a drag leaves near-duplicates.
    const points = current.points.filter((p, i, all) => i === 0 || Math.hypot(p.x - all[i - 1].x, p.y - all[i - 1].y) > 2)
    setDraftBoth(null)
    if (points.length < 3) {
      useWorkspace.getState().notify('info', 'Click at least three points, then double-click or press Enter to finish.')
      return
    }
    addMeasurement(current.tool === 'measure-area' ? 'area' : 'perimeter', points)
  }
  finishPolyRef.current = finishPoly

  const onSurfaceUp = (): void => {
    const current = draftRef.current
    if (current?.kind === 'poly') return
    setDraftBoth(null)
    if (!current) return
    // The shape as it was being drawn stays until the page has it.
    const keep = (work: Promise<unknown>): void => hold(<svg className={styles.draft}>{drawDraft(current)}</svg>, work)
    if (current.kind === 'ink') {
      if (current.points.length >= 2) keep(addAnnotation(tabId, page, ink(page, current.points, style)))
    } else if (current.kind === 'line') {
      const length = Math.hypot(current.to.x - current.from.x, current.to.y - current.from.y)
      if (length > 4) {
        if (current.tool === 'measure-calibrate') {
          useMeasure.getState().setCalibration({ points: length })
          finishTool()
        } else if (current.tool === 'measure-distance') {
          // The tool stays armed, so several distances can be measured one after another.
          keep(addMeasurement('distance', [current.from, current.to]))
        } else {
          const work = addAnnotation(tabId, page, lineAnnotation(current.tool as 'line', page, current.from, current.to, style))
          keep(work)
          void work.then(finishTool)
        }
      }
    } else {
      const area = normalise(current.from, current.to)
      const clicked = area.size.width < 4 && area.size.height < 4
      if (current.tool === 'sign-area') {
        if (!clicked) finishPickingArea({ page, rect: { x: area.origin.x, y: area.origin.y, width: area.size.width, height: area.size.height } })
      } else if (FORM_TOOLS.includes(current.tool)) {
        const [width, height] = DEFAULT_SIZE[current.tool]
        const box = clicked
          ? { x: current.from.x, y: current.from.y, width, height }
          : { x: area.origin.x, y: area.origin.y, width: area.size.width, height: area.size.height }
        // The tool stays armed, so several fields can be placed one after another.
        void createField(tabId, page, current.tool, box)
      } else if (current.tool === 'redact-area') {
        // The tool stays armed, so several areas can be marked one after another.
        if (!clicked) keep(addAnnotation(tabId, page, redactMark(page, [area], redactSettings)))
      } else if (current.tool === 'textbox') {
        const box = clicked ? rect(current.from.x, current.from.y, DEFAULT_TEXT_WIDTH, style.fontSize * 1.4) : area
        setNewText({ tool: 'textbox', area: box, initial: '' })
      } else if (!clicked) {
        const work = addAnnotation(tabId, page, shape(current.tool as 'rectangle', page, area, style))
        keep(work)
        void work.then(finishTool)
      }
    }
  }

  // --- Selecting, moving and resizing existing annotations ------------------

  const beginDrag = (event: React.PointerEvent, annotation: PdfAnnotationObject, handle: 'move' | HandleName | 'start' | 'end'): void => {
    event.stopPropagation()
    if (event.button !== 0) return
    selectAnnotation(tabId, annotation.id)
    if (handle === 'move' && !isMovable(annotation)) return
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    const points = (annotation as unknown as { linePoints?: { start: Position; end: Position } }).linePoints
    const state: Drag = {
      id: annotation.id,
      handle,
      start: toPoint(event),
      original: annotation.rect,
      current: annotation.rect,
      ends: points ? { start: points.start, end: points.end } : undefined
    }
    dragRef.current = state
    setDrag(state)
  }

  const moveDrag = (event: React.PointerEvent, annotation: PdfAnnotationObject): void => {
    const state = dragRef.current
    if (!state) return
    const point = toPoint(event)
    const dx = point.x - state.start.x
    const dy = point.y - state.start.y
    if (state.handle === 'start' || state.handle === 'end') {
      // One end of a line follows the pointer; Shift keeps the line to 45° steps.
      const other = state.handle === 'start' ? (annotation as unknown as { linePoints: { end: Position } }).linePoints.end : (annotation as unknown as { linePoints: { start: Position } }).linePoints.start
      const to = event.shiftKey ? ortho(other, point) : point
      const ends = state.handle === 'start' ? { start: to, end: other } : { start: other, end: to }
      dragRef.current = { ...state, ends, current: lineBounds(annotation, ends.start, ends.end) }
      setDrag(dragRef.current)
      return
    }
    const current =
      state.handle === 'move'
        ? rect(state.original.origin.x + dx, state.original.origin.y + dy, state.original.size.width, state.original.size.height)
        : resized(state.original, state.handle, dx, dy, keepsAspect(annotation))
    dragRef.current = { ...state, current }
    setDrag(dragRef.current)
  }

  const remeasure = (annotation: PdfAnnotationObject, points: Position[]): void => {
    const contents = annotation.contents ?? ''
    const kind = contents.startsWith('Distance') ? 'distance' : contents.startsWith('Perimeter') ? 'perimeter' : 'area'
    const label = measurementLabels(annotation, annotations)[0]
    const loose = annotation as unknown as { strokeColor?: string; strokeWidth?: number; opacity?: number }
    const textSize = (label as unknown as { fontSize?: number } | undefined)?.fontSize ?? 12
    const built = measurementAnnotations(kind, page, points, measureScale, { color: loose.strokeColor ?? '#0078D4', width: loose.strokeWidth ?? 1.5, opacity: loose.opacity ?? 1, fontSize: textSize })
    const shape = { ...annotation, rect: built.shape.rect, contents: built.shape.contents, ...(kind === 'distance' ? { linePoints: (built.shape as unknown as { linePoints: unknown }).linePoints } : { vertices: (built.shape as unknown as { vertices: unknown }).vertices }) } as PdfAnnotationObject
    const updates = label ? [shape, { ...label, rect: built.label.rect, contents: built.label.contents } as PdfAnnotationObject] : [shape]
    void changeAnnotations(tabId, page, updates, 'Resize measurement')
  }

  const endDrag = (annotation: PdfAnnotationObject): void => {
    const state = dragRef.current
    dragRef.current = null
    setDrag(null)
    if (!state) return
    const moved =
      Math.abs(state.current.origin.x - state.original.origin.x) > 0.5 ||
      Math.abs(state.current.origin.y - state.original.origin.y) > 0.5 ||
      Math.abs(state.current.size.width - state.original.size.width) > 0.5 ||
      Math.abs(state.current.size.height - state.original.size.height) > 0.5
    if (!moved) return
    if (isMeasurement(annotation) && state.handle !== 'move') {
      // A measurement that has been stretched reads its new size: its readout and label are made again from the new points.
      const points =
        (state.handle === 'start' || state.handle === 'end') && state.ends
          ? [state.ends.start, state.ends.end]
          : ((reshapeAnnotation(annotation, state.current) as unknown as { vertices?: Position[] }).vertices ?? [])
      if (points.length >= 2) remeasure(annotation, points)
      return
    }
    if ((state.handle === 'start' || state.handle === 'end') && state.ends) {
      void changeAnnotation(tabId, page, { ...annotation, linePoints: state.ends, rect: state.current } as PdfAnnotationObject)
      return
    }
    const reshaped = reshapeAnnotation(annotation, state.current)
    if (state.handle === 'move' && isMeasurement(annotation)) {
      // The text label of a measurement travels with its shape.
      const dx = state.current.origin.x - state.original.origin.x
      const dy = state.current.origin.y - state.original.origin.y
      const labels = measurementLabels(annotation, annotations).map((label) =>
        reshapeAnnotation(label, rect(label.rect.origin.x + dx, label.rect.origin.y + dy, label.rect.size.width, label.rect.size.height))
      )
      void changeAnnotations(tabId, page, [reshaped, ...labels], 'Move measurement')
    } else void changeAnnotation(tabId, page, reshaped)
  }

  const selected = annotations.find((a) => a.id === selectedId)
  const editing = annotations.find((a) => a.id === editingId)

  // --- Draft preview --------------------------------------------------------

  const drawDraft = (draft: Draft | null): React.ReactNode => {
    if (!draft) return null
    const color = style.color
    const strokeWidth = style.width * scale
    if (draft.kind === 'ink') {
      const points = draft.points.map((p) => `${p.x * scale},${p.y * scale}`).join(' ')
      return <polyline points={points} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    }
    if (draft.kind === 'line') {
      const measured = draft.tool === 'measure-distance'
      const calibrating = draft.tool === 'measure-calibrate'
      return (
        <>
          <line
            x1={draft.from.x * scale}
            y1={draft.from.y * scale}
            x2={draft.to.x * scale}
            y2={draft.to.y * scale}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={calibrating ? '6 4' : undefined}
          />
          {measured && (
            <DraftReadout
              at={{ x: (draft.from.x + draft.to.x) / 2, y: (draft.from.y + draft.to.y) / 2 }}
              scale={scale}
              color={color}
              text={readMeasurement('distance', [draft.from, draft.to], measureScale).text}
            />
          )}
        </>
      )
    }
    if (draft.kind === 'poly') {
      const points = [...draft.points, draft.cursor]
      const closing = points.length >= 3
      const area = draft.tool === 'measure-area'
      const text = closing
        ? readMeasurement(area ? 'area' : 'perimeter', points, measureScale).text
        : `${formatNumber(pathLength(points) * lengthPerPoint(measureScale))} ${measureScale.worldUnit}`
      const drawn = points.map((p) => `${p.x * scale},${p.y * scale}`).join(' ')
      return (
        <>
          {closing ? (
            <polygon points={drawn} fill={area ? color : 'none'} fillOpacity={0.12} stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" />
          ) : (
            <polyline points={drawn} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
          )}
          {draft.points.map((p, index) => (
            <circle key={index} cx={p.x * scale} cy={p.y * scale} r={3.5} fill={tokens.colorNeutralBackground1} stroke={color} strokeWidth={1.5} />
          ))}
          <DraftReadout at={draft.cursor} scale={scale} color={color} text={text} offset />
        </>
      )
    }
    const area = normalise(draft.from, draft.to)
    const box = { x: area.origin.x * scale, y: area.origin.y * scale, width: area.size.width * scale, height: area.size.height * scale }
    if (draft.tool === 'sign-area' || FORM_TOOLS.includes(draft.tool)) {
      return <rect {...box} rx={2} fill="color-mix(in srgb, var(--colorBrandStroke1) 10%, transparent)" stroke={tokens.colorBrandStroke1} strokeWidth={1.5} strokeDasharray="5 3" />
    }
    if (draft.tool === 'redact-area') {
      return <rect {...box} rx={2} fill="rgba(232, 17, 35, 0.14)" stroke="#E81123" strokeWidth={1.5} strokeDasharray="5 3" />
    }
    if (draft.tool === 'ellipse') {
      return <ellipse cx={box.x + box.width / 2} cy={box.y + box.height / 2} rx={box.width / 2} ry={box.height / 2} fill="none" stroke={color} strokeWidth={strokeWidth} />
    }
    return <rect {...box} rx={draft.tool === 'textbox' ? 2 : undefined} fill="none" stroke={draft.tool === 'textbox' ? tokens.colorBrandStroke1 : color} strokeWidth={draft.tool === 'textbox' ? 1.5 : strokeWidth} strokeDasharray={draft.tool === 'textbox' ? '4 3' : undefined} />
  }
  const draftShape = drawDraft(draft)

  const popoverAt = (annotation: PdfAnnotationObject): React.CSSProperties => ({
    left: annotation.rect.origin.x * scale,
    top: (annotation.rect.origin.y + annotation.rect.size.height) * scale + 8
  })

  return (
    <div
      ref={layerRef}
      className={mergeClasses(styles.layer, surface && styles.surface)}
      style={{ pointerEvents: surface ? 'auto' : 'none' }}
      onPointerDown={surface ? onSurfaceDown : undefined}
      onPointerMove={surface ? onSurfaceMove : undefined}
      onPointerUp={surface ? onSurfaceUp : undefined}
      onDoubleClick={surface && POLY_TOOLS.includes(tool) ? finishPoly : undefined}
    >
      {redactions.map((mark) =>
        markAreas(mark).map((area, index) => (
          <div
            key={`${mark.id}:${index}`}
            className={styles.mark}
            aria-hidden="true"
            style={{
              left: area.origin.x * scale,
              top: area.origin.y * scale,
              width: area.size.width * scale,
              height: area.size.height * scale,
              fontSize: Math.max(8, Math.min(14, area.size.height * scale * 0.7))
            }}
          >
            {index === 0 ? ((mark as unknown as { overlayText?: string }).overlayText ?? '') : ''}
          </div>
        ))
      )}

      {draftShape && <svg className={styles.draft}>{draftShape}</svg>}
      {ghosts}

      {hitBoxes &&
        annotations
          // In normal viewing, text markup (a highlight) is left alone so the text under it can still be selected.
          .filter((annotation) => mode !== 'view' || isMovable(annotation))
          .map((annotation) => {
          const isSelected = annotation.id === selectedId
          const area = drag?.id === annotation.id ? drag.current : annotation.rect
          const movable = isMovable(annotation)
          const isLine = annotation.type === PdfAnnotationSubtype.LINE
          const edge = isEdgeShape(annotation)
          const grab = {
            onPointerDown: (event: React.PointerEvent<SVGElement>) => beginDrag(event, annotation, 'move'),
            onPointerMove: (event: React.PointerEvent<SVGElement>) => moveDrag(event, annotation),
            onPointerUp: () => endDrag(annotation),
            onPointerEnter: () => setHoverId(annotation.id),
            onPointerLeave: () => setHoverId((current) => (current === annotation.id ? null : current)),
            onDoubleClick: () => editAnnotation(tabId, annotation.id)
          } as unknown as React.SVGProps<SVGElement>
          const ends = drag?.id === annotation.id && drag.ends ? drag.ends : (annotation as unknown as { linePoints?: { start: Position; end: Position } }).linePoints
          const areaW = area.size.width * scale
          const areaH = area.size.height * scale
          const compactFrame = isCompactFrame(areaW, areaH)
          return (
            <div
              key={annotation.id}
              data-annotation-ui
              role="button"
              aria-label={annotation.contents ? `Annotation: ${annotation.contents}` : 'Annotation'}
              className={mergeClasses(styles.box, !edge && styles.boxHover, movable && isSelected && styles.boxMovable, edge && hoverId === annotation.id && !isSelected && !isLine && 'folio-sel-hover', isSelected && !isLine && 'folio-sel-frame', compactFrame && 'folio-sel-frame--compact')}
              style={{
                // A drawn line is picked up by the line itself (see EdgeShapes); the box round it lets the pointer through.
                pointerEvents: edge ? 'none' : 'auto',
                left: area.origin.x * scale,
                top: area.origin.y * scale,
                width: area.size.width * scale,
                height: area.size.height * scale
              }}
              onPointerDown={edge ? undefined : (event) => beginDrag(event, annotation, 'move')}
              onPointerMove={edge ? undefined : (event) => moveDrag(event, annotation)}
              onPointerUp={edge ? undefined : () => endDrag(annotation)}
              onDoubleClick={edge ? undefined : () => editAnnotation(tabId, annotation.id)}
            >
              {edge && <EdgeShapes annotation={annotation} scale={scale} selected={isSelected} hovered={hoverId === annotation.id} area={area} handlers={grab} />}
              {isSelected &&
                isLine &&
                ends &&
                (['start', 'end'] as const).map((which) => (
                  <Handle
                    key={which}
                    variant="node"
                    dragging={drag?.id === annotation.id && drag.handle === which}
                    cursor={drag?.id === annotation.id && drag.handle === which ? 'grabbing' : 'grab'}
                    style={handleCenter((ends[which].x - area.origin.x) * scale, (ends[which].y - area.origin.y) * scale)}
                    onPointerDown={(event) => beginDrag(event, annotation, which)}
                    onPointerMove={(event) => moveDrag(event, annotation)}
                    onPointerUp={() => endDrag(annotation)}
                  />
                ))}
              {isSelected &&
                !isLine &&
                isResizable(annotation) &&
                HANDLES.map((handle) => {
                  const display = gripDisplay(handle, area.size.width * scale, area.size.height * scale)
                  if (!display.visible) return null
                  return (
                    <Handle
                      key={handle}
                      variant={handleVariant(handle)}
                      compact={display.compact}
                      dragging={drag?.id === annotation.id && drag.handle === handle}
                      cursor={handleCursor[handle]}
                      style={handlePosition(handle)}
                      onPointerDown={(event) => beginDrag(event, annotation, handle)}
                      onPointerMove={(event) => moveDrag(event, annotation)}
                      onPointerUp={() => endDrag(annotation)}
                    />
                  )
                })}
            </div>
          )
        })}

      {selected && !drag && !editing && !newText && hitBoxes && (
        <SelectionBar tabId={tabId} page={page} annotation={selected} scale={scale} tool={tool} />
      )}

      {editing && editing.type === PdfAnnotationSubtype.FREETEXT && (
        <TextEditor
          key={editing.id}
          area={editing.rect}
          scale={scale}
          fontSize={(editing as unknown as { fontSize: number }).fontSize}
          color={(editing as unknown as { fontColor: string }).fontColor}
          initial={editing.contents ?? ''}
          onCommit={(text, size) => {
            if (text.trim().length === 0) void deleteAnnotation(tabId, page, editing)
            else {
              const work = changeAnnotation(tabId, page, { ...withContents(editing, text), rect: rect(editing.rect.origin.x, editing.rect.origin.y, size.width, size.height) } as PdfAnnotationObject)
              // The old text is still in the page until it is drawn again, so the new text is drawn over it on a patch of paper.
              hold(
                <GhostText
                  left={editing.rect.origin.x * scale}
                  top={editing.rect.origin.y * scale}
                  minWidth={size.width * scale}
                  minHeight={size.height * scale}
                  fontSize={(editing as unknown as { fontSize: number }).fontSize * scale}
                  color={(editing as unknown as { fontColor: string }).fontColor}
                  text={text}
                  opaque
                />,
                work
              )
            }
            editAnnotation(tabId, null)
          }}
          onCancel={() => selectAnnotation(tabId, editing.id)}
        />
      )}

      {editing && editing.type !== PdfAnnotationSubtype.FREETEXT && (
        <CommentPopover
          key={editing.id}
          style={popoverAt(editing)}
          initial={editing.type === PdfAnnotationSubtype.REDACT ? ((editing as unknown as { overlayText?: string }).overlayText ?? '') : (editing.contents ?? '')}
          placeholder={editing.type === PdfAnnotationSubtype.REDACT ? 'Overlay text, for example [REDACTED]' : 'Add a comment'}
          onSave={(text) => {
            void changeAnnotation(
              tabId,
              page,
              editing.type === PdfAnnotationSubtype.REDACT
                ? ({ ...editing, overlayText: text } as PdfAnnotationObject)
                : withContents(editing, text)
            )
            selectAnnotation(tabId, editing.id)
          }}
          onCancel={() => selectAnnotation(tabId, editing.id)}
          onDelete={() => void deleteAnnotation(tabId, page, editing)}
          classes={styles}
        />
      )}

      {newText && (
        <TextEditor
          area={newText.area}
          scale={scale}
          fontSize={style.fontSize}
          color={style.color}
          initial={newText.initial}
          onCommit={(text, size) => {
            const pending = newText
            setNewText(null)
            if (text.trim().length > 0) {
              const area = rect(pending.area.origin.x, pending.area.origin.y, size.width, size.height)
              // Fill & Sign text is page text (Edit can change it later); a text comment stays a comment.
              const work =
                pending.tool === 'fs-text' || pending.tool === 'fs-date'
                  ? addFillText(tabId, page, { x: area.origin.x, y: area.origin.y, width: Math.max(size.width, 20) }, text, style, pending.tool === 'fs-date' ? 'Add date' : 'Add text')
                  : addAnnotation(tabId, page, freeText(page, area, text, style))
              // The text stays where it was typed until the page has it.
              hold(<GhostText left={area.origin.x * scale} top={area.origin.y * scale} minWidth={size.width * scale} minHeight={size.height * scale} fontSize={style.fontSize * scale} color={style.color} text={text} />, work)
              void work.then(finishTool)
            } else {
              finishTool()
            }
          }}
          onCancel={() => {
            setNewText(null)
            finishTool()
          }}
        />
      )}
    </div>
  )
}

/** The running measurement shown beside the pointer while a shape is being drawn. */
function DraftReadout({ at, scale, color, text, offset }: { at: Position; scale: number; color: string; text: string; offset?: boolean }): React.JSX.Element {
  const x = at.x * scale + (offset ? 12 : 0)
  const y = at.y * scale - (offset ? 12 : 8)
  const width = text.length * 7 + 12
  return (
    <g pointerEvents="none">
      <rect x={x - 7} y={y - 14} width={width + 2} height={20} rx={10} fill="rgba(24, 24, 27, 0.9)" stroke={color} strokeWidth={1} />
      <text x={x} y={y} fontSize={11} fontWeight={600} fontFamily="Segoe UI Variable Text, Segoe UI, Arial, sans-serif" fill="#FFFFFF">
        {text}
      </text>
    </g>
  )
}

interface TextEditorProps {
  area: Rect
  scale: number
  fontSize: number
  color: string
  initial: string
  onCommit(text: string, size: { width: number; height: number }): void
  onCancel(): void
}

/** A text box typed into directly on the page. */
function TextEditor({ area, scale, fontSize, color, initial, onCommit, onCancel }: TextEditorProps): React.JSX.Element {
  const styles = useStyles()
  const ref = useRef<HTMLTextAreaElement>(null)
  const done = useRef(false)

  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])

  const commit = (): void => {
    if (done.current) return
    done.current = true
    const element = ref.current
    const size = element
      ? { width: Math.max(MIN_SIZE, element.offsetWidth / scale), height: Math.max(MIN_SIZE, element.offsetHeight / scale) }
      : { width: area.size.width, height: area.size.height }
    onCommit(element?.value ?? '', size)
  }

  return (
    <textarea
      ref={ref}
      className={styles.editor}
      defaultValue={initial}
      aria-label="Text box"
      data-annotation-ui
      spellCheck={false}
      style={{
        left: area.origin.x * scale,
        top: area.origin.y * scale,
        minWidth: area.size.width * scale,
        minHeight: area.size.height * scale,
        fontSize: fontSize * scale,
        color
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onBlur={commit}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          done.current = true
          onCancel()
        } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault()
          commit()
        }
      }}
    />
  )
}

interface CommentPopoverProps {
  style: React.CSSProperties
  initial: string
  placeholder: string
  onSave(text: string): void
  onCancel(): void
  onDelete(): void
  classes: ReturnType<typeof useStyles>
}

/** Where the user types the comment attached to a note, highlight or shape. */
function CommentPopover({ style, initial, placeholder, onSave, onCancel, onDelete, classes }: CommentPopoverProps): React.JSX.Element {
  const [text, setText] = useState(initial)
  return (
    <div data-annotation-ui className={classes.popover} style={style} onPointerDown={(event) => event.stopPropagation()}>
      <Textarea
        autoFocus
        resize="vertical"
        rows={4}
        value={text}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(_event, data) => setText(data.value)}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Escape') onCancel()
          else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) onSave(text)
        }}
      />
      <div className={classes.popoverActions}>
        <Button size="small" appearance="subtle" onClick={onDelete}>
          Delete markup
        </Button>
        <span>
          <Button size="small" appearance="secondary" onClick={onCancel}>
            Cancel
          </Button>{' '}
          <Button size="small" appearance="primary" onClick={() => onSave(text)}>
            Save
          </Button>
        </span>
      </div>
    </div>
  )
}
