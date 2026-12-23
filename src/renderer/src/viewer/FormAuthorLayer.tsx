import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Checkbox, Field, Input, makeStyles, mergeClasses, Textarea, tokens, Tooltip } from '@fluentui/react-components'
import { Delete20Regular } from '@fluentui/react-icons'
import { PDF_FORM_FIELD_TYPE, type Position, type Rect } from '@embedpdf/models'
import type { PdfWidgetAnnoObject } from '../engine/types'
import { changeWidget, changeWidgets, deleteWidget, FIELD_FILLS, FLAG_READ_ONLY, FLAG_REQUIRED, selectWidget, selectWidgets, useFormAuthor } from '../store/formauthor'
import { useMarkup } from '../store/markup'
import { useWorkspace } from '../store/workspace'
import { rect } from './annotationFactory'
import { HANDLES, handleCursor, handlePosition, layerPoint, resized, type Handle as HandleName } from './geometry'
import { gripDisplay, Handle, handleVariant, isCompactFrame } from './Handle'
import { ColorSwatches, SizeField } from '../ui/index'

const useStyles = makeStyles({
  layer: { position: 'absolute', inset: 0, zIndex: 17, pointerEvents: 'none' },
  surface: { position: 'absolute', inset: 0, pointerEvents: 'none' },
  surfaceOn: { pointerEvents: 'auto' },
  marquee: { position: 'absolute', pointerEvents: 'none' },
  box: {
    position: 'absolute',
    boxSizing: 'border-box',
    borderRadius: '6px',
    border: '1px solid color-mix(in srgb, var(--colorBrandStroke1) 42%, rgba(20, 24, 31, 0.25))',
    backgroundColor: 'color-mix(in srgb, var(--colorBrandStroke1) 10%, rgba(255, 255, 255, 0.45))',
    display: 'grid',
    placeItems: 'center',
    overflow: 'visible',
    transition: 'background-color var(--folio-motion-fast) ease-out, box-shadow var(--folio-motion-fast) ease-out'
  },
  boxHit: {
    pointerEvents: 'auto',
    cursor: 'move',
    ':hover': {
      backgroundColor: 'color-mix(in srgb, var(--colorBrandStroke1) 15%, rgba(255, 255, 255, 0.35))',
      boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--colorBrandStroke1) 55%, transparent)'
    }
  },
  selected: {
    border: 'none',
    backgroundColor: 'color-mix(in srgb, var(--colorBrandStroke1) 12%, rgba(255, 255, 255, 0.35))'
  },
  tag: {
    maxWidth: '90%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    padding: '1px 5px',
    borderRadius: '4px',
    fontSize: '10px',
    fontWeight: 500,
    lineHeight: '14px',
    color: 'white',
    backgroundColor: 'rgba(24, 24, 27, 0.82)',
    pointerEvents: 'none'
  },
  panel: {
    position: 'absolute',
    zIndex: 30,
    pointerEvents: 'auto',
    width: '270px',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    boxShadow: tokens.shadow16
  },
  row: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  muted: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 }
})

const KIND: Record<number, string> = {
  [PDF_FORM_FIELD_TYPE.PUSHBUTTON]: 'Button',
  [PDF_FORM_FIELD_TYPE.TEXTFIELD]: 'Text field',
  [PDF_FORM_FIELD_TYPE.CHECKBOX]: 'Check box',
  [PDF_FORM_FIELD_TYPE.RADIOBUTTON]: 'Radio button',
  [PDF_FORM_FIELD_TYPE.COMBOBOX]: 'Drop-down list',
  [PDF_FORM_FIELD_TYPE.LISTBOX]: 'List box',
  [PDF_FORM_FIELD_TYPE.SIGNATURE]: 'Signature field'
}

interface Drag {
  handle: 'move' | HandleName
  start: Position
  /** The field that was grabbed. */
  original: Rect
  current: Rect
  /** Every field that moves with it (the selected ones), as they were. */
  group: PdfWidgetAnnoObject[]
}

const FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 24]

/** Boxes for the fields on a page while a form is being prepared: select, move, resize, edit and delete them. */
export function FormAuthorLayer({ tabId, page, scale }: { tabId: string; page: number; scale: number }): React.JSX.Element | null {
  const styles = useStyles()
  const view = useWorkspace((s) => s.views[tabId])
  const markup = useMarkup((s) => s.docs[tabId]?.pages[page]?.widgets)
  const selection = useFormAuthor((s) => s.selected)
  const more = useFormAuthor((s) => s.more)
  const layerRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const [marquee, setMarquee] = useState<{ from: Position; to: Position } | null>(null)
  const widgets = useMemo(() => markup ?? [], [markup])
  const preview = useFormAuthor((s) => s.preview)
  const active = view?.mode === 'form' && !preview
  const selectTool = (view?.tool ?? 'select') === 'select'
  const here = selection && selection.tabId === tabId && selection.page === page
  const chosen = new Set(here ? [selection.id, ...more] : [])
  const selected = here && chosen.size === 1 ? widgets.find((w) => w.id === selection.id) : undefined

  if (!active) return null

  const toPoint = (event: { clientX: number; clientY: number }): Position => {
    const point = layerPoint(layerRef.current!, event.clientX, event.clientY, view?.viewRotation ?? 0)
    return { x: point.x / scale, y: point.y / scale }
  }

  const begin = (event: React.PointerEvent, widget: PdfWidgetAnnoObject, handle: 'move' | HandleName): void => {
    event.stopPropagation()
    if (event.button !== 0) return
    // Shift or Ctrl adds the field to the selection (or takes it out); a plain click on a field outside the selection replaces it.
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      selectWidget(tabId, page, widget.id, true)
      return
    }
    if (!chosen.has(widget.id)) selectWidget(tabId, page, widget.id)
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    const group = handle === 'move' && chosen.has(widget.id) ? widgets.filter((w) => chosen.has(w.id)) : [widget]
    const state: Drag = { handle, start: toPoint(event), original: widget.rect, current: widget.rect, group }
    dragRef.current = state
    setDrag(state)
  }
  const move = (event: React.PointerEvent, widget: PdfWidgetAnnoObject): void => {
    const state = dragRef.current
    if (!state) return
    const point = toPoint(event)
    const dx = point.x - state.start.x
    const dy = point.y - state.start.y
    const square = widget.field.type === PDF_FORM_FIELD_TYPE.CHECKBOX || widget.field.type === PDF_FORM_FIELD_TYPE.RADIOBUTTON
    const current =
      state.handle === 'move'
        ? rect(state.original.origin.x + dx, state.original.origin.y + dy, state.original.size.width, state.original.size.height)
        : resized(state.original, state.handle, dx, dy, square)
    dragRef.current = { ...state, current }
    setDrag(dragRef.current)
  }
  const end = (widget: PdfWidgetAnnoObject): void => {
    const state = dragRef.current
    dragRef.current = null
    setDrag(null)
    if (!state) return
    const changed =
      Math.abs(state.current.origin.x - state.original.origin.x) > 0.5 ||
      Math.abs(state.current.origin.y - state.original.origin.y) > 0.5 ||
      Math.abs(state.current.size.width - state.original.size.width) > 0.5 ||
      Math.abs(state.current.size.height - state.original.size.height) > 0.5
    if (!changed) return
    if (state.group.length > 1) {
      // Everything selected moves by the same amount, as one step.
      const dx = state.current.origin.x - state.original.origin.x
      const dy = state.current.origin.y - state.original.origin.y
      void changeWidgets(
        tabId,
        page,
        state.group.map((before) => ({ before, after: { ...before, rect: rect(before.rect.origin.x + dx, before.rect.origin.y + dy, before.rect.size.width, before.rect.size.height) } as PdfWidgetAnnoObject })),
        'Move fields'
      )
    } else {
      void changeWidget(tabId, page, widget, { ...widget, rect: state.current })
    }
  }

  // Dragging on the empty page draws a rectangle that selects the fields it touches.
  const surfaceDown = (event: React.PointerEvent): void => {
    if (event.button !== 0 || event.target !== event.currentTarget) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const point = toPoint(event)
    setMarquee({ from: point, to: point })
  }
  const surfaceMove = (event: React.PointerEvent): void => {
    if (marquee) setMarquee({ ...marquee, to: toPoint(event) })
  }
  const surfaceUp = (event: React.PointerEvent): void => {
    if (!marquee) return
    const area = { x: Math.min(marquee.from.x, marquee.to.x), y: Math.min(marquee.from.y, marquee.to.y), width: Math.abs(marquee.to.x - marquee.from.x), height: Math.abs(marquee.to.y - marquee.from.y) }
    setMarquee(null)
    if (area.width < 3 && area.height < 3) {
      // A click on nothing: nothing stays selected.
      if (!(event.shiftKey || event.ctrlKey || event.metaKey)) selectWidget(tabId, page, null)
      return
    }
    const hit = widgets
      .filter((w) => w.rect.origin.x < area.x + area.width && w.rect.origin.x + w.rect.size.width > area.x && w.rect.origin.y < area.y + area.height && w.rect.origin.y + w.rect.size.height > area.y)
      .map((w) => w.id)
    selectWidgets(tabId, page, hit)
  }

  return (
    <div ref={layerRef} className={styles.layer}>
      <div className={mergeClasses(styles.surface, selectTool && styles.surfaceOn)} onPointerDown={surfaceDown} onPointerMove={surfaceMove} onPointerUp={surfaceUp} />
      {marquee && (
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
      {widgets.map((widget) => {
        const isSelected = chosen.has(widget.id)
        // While a group is dragged, each field moves by what the grabbed one has moved.
        const moving = drag && drag.handle === 'move' && drag.group.some((w) => w.id === widget.id)
        const area =
          drag && drag.handle !== 'move' && isSelected
            ? drag.current
            : moving
              ? rect(
                  widget.rect.origin.x + (drag.current.origin.x - drag.original.origin.x),
                  widget.rect.origin.y + (drag.current.origin.y - drag.original.origin.y),
                  widget.rect.size.width,
                  widget.rect.size.height
                )
              : widget.rect
        const boxW = area.size.width * scale
        const boxH = area.size.height * scale
        return (
          <div
            key={widget.id}
            className={mergeClasses(styles.box, selectTool && styles.boxHit, isSelected && styles.selected, isSelected && 'folio-sel-frame', isCompactFrame(boxW, boxH) && 'folio-sel-frame--compact')}
            style={{ left: area.origin.x * scale, top: area.origin.y * scale, width: area.size.width * scale, height: area.size.height * scale }}
            onPointerDown={selectTool ? (event) => begin(event, widget, 'move') : undefined}
            onPointerMove={selectTool ? (event) => move(event, widget) : undefined}
            onPointerUp={selectTool ? () => end(widget) : undefined}
          >
            {area.size.width * scale > 48 && <span className={styles.tag}>{widget.field.name}</span>}
            {selected?.id === widget.id &&
              selectTool &&
              HANDLES.map((handle) => {
                const display = gripDisplay(handle, area.size.width * scale, area.size.height * scale)
                if (!display.visible) return null
                return (
                  <Handle
                    key={handle}
                    variant={handleVariant(handle)}
                    compact={display.compact}
                    dragging={drag?.handle === handle}
                    cursor={handleCursor[handle]}
                    style={handlePosition(handle)}
                    onPointerDown={(event) => begin(event, widget, handle)}
                    onPointerMove={(event) => move(event, widget)}
                    onPointerUp={() => end(widget)}
                  />
                )
              })}
          </div>
        )
      })}
      {selected && !drag && (
        <FieldProperties
          key={selected.id}
          tabId={tabId}
          page={page}
          widget={selected}
          style={{ left: Math.max(0, selected.rect.origin.x * scale), top: (selected.rect.origin.y + selected.rect.size.height) * scale + 10 }}
        />
      )}
    </div>
  )
}

function FieldProperties({
  tabId,
  page,
  widget,
  style
}: {
  tabId: string
  page: number
  widget: PdfWidgetAnnoObject
  style: React.CSSProperties
}): React.JSX.Element {
  const styles = useStyles()
  const type = widget.field.type
  const [name, setName] = useState(widget.field.name)
  const [options, setOptions] = useState(((widget.field as { options?: { label: string }[] }).options ?? []).map((o) => o.label).join('\n'))
  useEffect(() => setName(widget.field.name), [widget.field.name])
  const hasOptions = type === PDF_FORM_FIELD_TYPE.COMBOBOX || type === PDF_FORM_FIELD_TYPE.LISTBOX
  const hasFont = type === PDF_FORM_FIELD_TYPE.TEXTFIELD || hasOptions
  const flag = widget.field.flag

  const apply = (patch: Partial<PdfWidgetAnnoObject>, field: Record<string, unknown> = {}): void =>
    void changeWidget(tabId, page, widget, { ...widget, ...patch, field: { ...widget.field, ...field } } as PdfWidgetAnnoObject)
  const toggle = (bit: number, on: boolean): void => apply({}, { flag: on ? flag | bit : flag & ~bit })
  const commitName = (): void => {
    const next = name.trim()
    if (next && next !== widget.field.name) apply({}, { name: next })
    else setName(widget.field.name)
  }
  const commitOptions = (): void => {
    const list = options.split('\n').map((line) => line.trim()).filter(Boolean)
    const current = ((widget.field as { options?: { label: string }[] }).options ?? []).map((o) => o.label)
    if (list.join('\n') !== current.join('\n') && list.length > 0) {
      apply({}, { options: list.map((label) => ({ label, value: label, isSelected: false })) })
    }
  }

  return (
    <div className={styles.panel} style={style} onPointerDown={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
      <span className={styles.muted}>{KIND[type] ?? 'Field'}</span>
      <Field
        label={type === PDF_FORM_FIELD_TYPE.RADIOBUTTON ? 'Group name' : 'Name'}
        hint={type === PDF_FORM_FIELD_TYPE.RADIOBUTTON ? 'Radio buttons with the same group name work as one choice.' : undefined}
      >
        <Input
          size="small"
          value={name}
          onChange={(_event, data) => setName(data.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commitName()
          }}
        />
      </Field>
      {hasOptions && (
        <Field label="Choices (one per line)">
          <Textarea size="small" rows={4} resize="vertical" value={options} onChange={(_event, data) => setOptions(data.value)} onBlur={commitOptions} />
        </Field>
      )}
      {type !== PDF_FORM_FIELD_TYPE.SIGNATURE && (
        <div className={styles.row}>
          <Checkbox checked={(flag & FLAG_REQUIRED) !== 0} label="Required" onChange={(_event, data) => toggle(FLAG_REQUIRED, data.checked === true)} />
          <Checkbox checked={(flag & FLAG_READ_ONLY) !== 0} label="Read-only" onChange={(_event, data) => toggle(FLAG_READ_ONLY, data.checked === true)} />
        </div>
      )}
      {hasFont && (
        <Field label="Text size">
          <SizeField kind="text" options={FONT_SIZES} value={Math.round(widget.fontSize || 11)} onChange={(size) => apply({ fontSize: size })} />
        </Field>
      )}
      {type !== PDF_FORM_FIELD_TYPE.SIGNATURE && (
        <div className={styles.row}>
          <span className={styles.muted}>Background color</span>
          <ColorSwatches colors={FIELD_FILLS} value={widget.color ?? 'transparent'} label="Background color" itemLabel="Background" onChange={(fill) => apply({ color: fill })} />
        </div>
      )}
      <div className={styles.row}>
        <Tooltip content="Delete field (Del)" relationship="label">
          <Button size="small" appearance="subtle" icon={<Delete20Regular />} onClick={() => void deleteWidget(tabId, page, widget)}>
            Delete
          </Button>
        </Tooltip>
      </div>
    </div>
  )
}
