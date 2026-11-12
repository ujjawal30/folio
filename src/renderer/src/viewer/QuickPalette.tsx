import { useRef, useState } from 'react'
import {
  makeStyles,
  mergeClasses,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Select,
  Text,
  tokens,
  Tooltip
} from '@fluentui/react-components'
import {
  ArrowRight20Regular,
  Circle20Filled,
  RectangleLandscape20Regular,
  Subtract20Regular,
  ArrowTrending20Regular,
  Calendar20Regular,
  Checkmark20Regular,
  Circle20Regular,
  Comment20Regular,
  CommentNote20Regular,
  Cursor20Regular,
  Dismiss20Regular,
  EyeOff20Regular,
  HandLeft20Regular,
  Highlight20Regular,
  Line20Regular,
  LineThickness20Regular,
  MoreHorizontal20Regular,
  Pen20Regular,
  Pin20Filled,
  Pin20Regular,
  Ruler20Regular,
  ScreenCut20Regular,
  Signature20Regular,
  Square20Regular,
  Tag20Regular,
  TextEditStyle20Regular,
  TextStrikethrough20Regular,
  TextT20Regular,
  TextUnderline20Regular,
  ZoomIn20Regular
} from '@fluentui/react-icons'
import { enterMode, enterTool, setAreaTool } from '../store/actions'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { isTextMarkupTool, PALETTE, STAMPS, useStampChoice, useToolStyles, type ToolId, type ToolMode } from './markupTools'
import { applyTextMarkup } from './selectionMarkup'
import { hasSignature, useSignatures } from './signatures'
import { COLOR_TOOLS, FONT_SIZES, SIZED_TOOLS, TEXT_TOOLS, WIDTHS } from './toolOptions'

const useStyles = makeStyles({
  palette: {
    position: 'absolute',
    zIndex: 20,
    width: '56px',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '2px',
    padding: '4px 0 6px',
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: surfaces.panel,
    border: `1px solid ${surfaces.stroke}`,
    boxShadow: tokens.shadow16
  },
  handle: {
    width: '100%',
    height: '14px',
    display: 'grid',
    placeItems: 'center',
    cursor: 'grab',
    touchAction: 'none',
    '::after': { content: '""', width: '24px', height: '3px', borderRadius: '2px', backgroundColor: tokens.colorNeutralStroke1 }
  },
  tile: {
    position: 'relative',
    width: '40px',
    height: '40px',
    padding: 0,
    display: 'grid',
    placeItems: 'center',
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    '& svg': { width: '22px', height: '22px' }
  },
  active: {
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    ':hover': { backgroundColor: tokens.colorBrandBackgroundHover }
  },
  corner: {
    position: 'absolute',
    right: '4px',
    bottom: '4px',
    width: 0,
    height: 0,
    borderLeft: '5px solid transparent',
    borderBottom: '5px solid currentColor'
  },
  divider: { width: '32px', height: '1px', backgroundColor: surfaces.stroke, margin: '4px 0' },
  dot: { width: '20px', height: '20px', borderRadius: '50%', border: `1px solid ${tokens.colorNeutralStroke1}` },
  swatches: { display: 'grid', gridTemplateColumns: 'repeat(6, 22px)', gap: tokens.spacingHorizontalS },
  swatch: { width: '22px', height: '22px', padding: 0, borderRadius: '50%', border: `1px solid ${tokens.colorNeutralStroke1}`, cursor: 'pointer' },
  swatchActive: { outline: `2px solid ${tokens.colorBrandStroke1}`, outlineOffset: '1px' },
  widthRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    width: '100%',
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  widthRowOn: { backgroundColor: surfaces.selected },
  stroke: { display: 'block', width: '56px', backgroundColor: 'currentColor', borderRadius: '2px' },
  options: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: '180px' }
})

type Entry =
  | { id: string; label: string; icon: React.ReactElement; action: 'select' | 'pan' | 'zoom' | 'snapshot' }
  | { id: string; label: string; icon: React.ReactElement; tool: ToolId; mode: Exclude<ToolMode, 'view'> }

interface Group {
  id: string
  label: string
  entries: Entry[]
}

const tool = (id: string, label: string, icon: React.ReactElement, toolId: ToolId, mode: Exclude<ToolMode, 'view'> = 'comment'): Entry => ({
  id,
  label,
  icon,
  tool: toolId,
  mode
})

/** The palette's tools, in Acrobat's order. A flyout lists only what this app can place. */
const GROUPS: Group[] = [
  {
    id: 'select',
    label: 'Select',
    entries: [
      { id: 'select', label: 'Select', icon: <Cursor20Regular />, action: 'select' },
      { id: 'pan', label: 'Pan', icon: <HandLeft20Regular />, action: 'pan' },
      { id: 'zoom', label: 'Marquee zoom', icon: <ZoomIn20Regular />, action: 'zoom' }
    ]
  },
  {
    id: 'comment',
    label: 'Add a comment',
    entries: [tool('note', 'Add a comment', <Comment20Regular />, 'note'), tool('textbox', 'Add text comment', <CommentNote20Regular />, 'textbox')]
  },
  {
    id: 'highlight',
    label: 'Highlight text',
    entries: [
      tool('highlight', 'Highlight', <Highlight20Regular />, 'highlight'),
      tool('underline', 'Underline', <TextUnderline20Regular />, 'underline'),
      tool('strikeout', 'Strikethrough', <TextStrikethrough20Regular />, 'strikeout'),
      tool('squiggly', 'Squiggly underline', <TextEditStyle20Regular />, 'squiggly')
    ]
  },
  {
    id: 'draw',
    label: 'Draw',
    entries: [
      tool('pen', 'Draw', <Pen20Regular />, 'pen'),
      tool('line', 'Line', <Line20Regular />, 'line'),
      tool('arrow', 'Arrow', <ArrowRight20Regular />, 'arrow'),
      tool('rectangle', 'Rectangle', <Square20Regular />, 'rectangle'),
      tool('ellipse', 'Circle', <Circle20Regular />, 'ellipse'),
      tool('stamp', 'Stamps palette', <Tag20Regular />, 'stamp')
    ]
  },
  {
    id: 'type',
    label: 'Type text',
    entries: [
      tool('fs-text', 'Type text', <TextT20Regular />, 'fs-text', 'fillsign'),
      tool('fs-cross', 'Crossmark', <Dismiss20Regular />, 'fs-cross', 'fillsign'),
      tool('fs-check', 'Checkmark', <Checkmark20Regular />, 'fs-check', 'fillsign'),
      tool('fs-dot', 'Dot', <Circle20Filled />, 'fs-dot', 'fillsign'),
      tool('fs-rect', 'Rectangle', <RectangleLandscape20Regular />, 'fs-rect', 'fillsign'),
      tool('fs-line', 'Line', <Subtract20Regular />, 'fs-line', 'fillsign'),
      tool('fs-date', 'Date', <Calendar20Regular />, 'fs-date', 'fillsign')
    ]
  },
  {
    id: 'sign',
    label: 'Sign',
    entries: [tool('fs-signature', 'Sign', <Signature20Regular />, 'fs-signature', 'fillsign'), tool('fs-initials', 'Initials', <TextT20Regular />, 'fs-initials', 'fillsign')]
  },
  { id: 'snapshot', label: 'Snapshot: copy an area as a picture', entries: [{ id: 'snapshot', label: 'Snapshot', icon: <ScreenCut20Regular />, action: 'snapshot' }] }
]

/** Tools that live in a mode of their own: reached from the palette's ⋯ menu. */
const MORE: { label: string; icon: React.ReactElement; mode: Exclude<ToolMode, 'view'>; tool: ToolId }[] = [
  { label: 'Redact text and images', icon: <EyeOff20Regular />, mode: 'redact', tool: 'select' },
  { label: 'Measure', icon: <Ruler20Regular />, mode: 'measure', tool: 'measure-distance' },
  { label: 'Edit text', icon: <TextEditStyle20Regular />, mode: 'edit', tool: 'edit-text' }
]

// Prepare a form keeps its panel while a tool is picked here, so the palette works in it as in the others.
const PICK_MODES: ToolMode[] = ['view', 'comment', 'fillsign', 'form']

export function QuickPalette({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const view = useWorkspace((s) => s.views[tabId])
  const patchView = useWorkspace((s) => s.patchView)
  const toolStyles = useToolStyles((s) => s.styles)
  const setStyle = useToolStyles((s) => s.setStyle)
  const stamp = useStampChoice((s) => s.stamp)
  const setStamp = useStampChoice((s) => s.setStamp)
  useSignatures((s) => s.signatures)
  const openSignatureDialog = useSignatures((s) => s.openDialog)
  const [openId, setOpenId] = useState<string | null>(null)
  const [last, setLast] = useState<Record<string, string>>({})
  const [position, setPosition] = useState({ x: 12, y: 12 })
  const drag = useRef<{ dx: number; dy: number } | null>(null)
  if (!view) return null

  const selectActive = view.tool === 'select' && !view.panTool && !view.areaTool && PICK_MODES.includes(view.mode)
  const isActive = (entry: Entry): boolean =>
    'action' in entry
      ? entry.action === 'pan'
        ? view.panTool
        : entry.action === 'zoom' || entry.action === 'snapshot'
          ? view.areaTool === entry.action
          : selectActive && !view.areaTool
      : !view.panTool && !view.areaTool && view.tool === entry.tool && (view.mode === entry.mode || view.mode === 'form')

  const pick = (group: Group, entry: Entry): void => {
    setLast((current) => ({ ...current, [group.id]: entry.id }))
    if ('action' in entry) {
      if (entry.action === 'zoom' || entry.action === 'snapshot') setAreaTool(tabId, entry.action)
      else patchView(tabId, view.mode === 'form' ? { tool: 'select', panTool: entry.action === 'pan', areaTool: null } : { mode: 'view', tool: 'select', panTool: entry.action === 'pan', areaTool: null })
      return
    }
    if ((entry.tool === 'fs-signature' || entry.tool === 'fs-initials') && !hasSignature(entry.tool === 'fs-signature' ? 'signature' : 'initials')) {
      openSignatureDialog(true, entry.tool === 'fs-signature' ? 'signature' : 'initials')
      return
    }
    patchView(tabId, { panTool: false, areaTool: null })
    enterTool(tabId, entry.mode, entry.tool)
    // Choosing a text tool with text already selected marks it straight away.
    if (isTextMarkupTool(entry.tool)) void applyTextMarkup(tabId, entry.tool as 'highlight')
  }

  const current = view.tool
  const style = toolStyles[current]
  const showOptions = PICK_MODES.includes(view.mode) && current !== 'select' && !view.panTool
  const sized = SIZED_TOOLS.includes(current)
  const texty = TEXT_TOOLS.includes(current)

  const onHandleDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { dx: event.clientX - position.x, dy: event.clientY - position.y }
  }
  const onHandleMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!drag.current) return
    const parent = event.currentTarget.parentElement?.parentElement
    const maxX = (parent?.clientWidth ?? 600) - 60
    const maxY = (parent?.clientHeight ?? 600) - 120
    setPosition({
      x: Math.min(Math.max(0, event.clientX - drag.current.dx), Math.max(0, maxX)),
      y: Math.min(Math.max(0, event.clientY - drag.current.dy), Math.max(0, maxY))
    })
  }

  const keepFocus = (event: React.MouseEvent): void => event.preventDefault()

  return (
    <div className={styles.palette} style={{ left: position.x, top: position.y }} role="toolbar" aria-orientation="vertical" aria-label="Quick tools">
      <div
        className={styles.handle}
        onPointerDown={onHandleDown}
        onPointerMove={onHandleMove}
        onPointerUp={() => (drag.current = null)}
        aria-hidden
      />
      {GROUPS.map((group) => {
        const activeEntry = group.entries.find(isActive)
        const shown = activeEntry ?? group.entries.find((entry) => entry.id === last[group.id]) ?? group.entries[0]
        const tile = (
          <button
            type="button"
            className={mergeClasses(styles.tile, !!activeEntry && styles.active)}
            aria-label={group.label}
            aria-pressed={!!activeEntry}
            onMouseDown={keepFocus}
            onClick={() => {
              if (!activeEntry) pick(group, shown)
            }}
          >
            {shown.icon}
            {group.entries.length > 1 && <span className={styles.corner} />}
          </button>
        )
        if (group.entries.length === 1) {
          return (
            <Tooltip key={group.id} content={group.label} relationship="label" positioning="after">
              {tile}
            </Tooltip>
          )
        }
        return (
          <Menu
            key={group.id}
            open={openId === group.id}
            onOpenChange={(_event, data) => setOpenId(data.open ? group.id : null)}
            positioning={{ position: 'after', align: 'start', offset: 8 }}
          >
            <MenuTrigger disableButtonEnhancement>
              <Tooltip content={group.label} relationship="label" positioning="after">
                {tile}
              </Tooltip>
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                {group.entries.map((entry) =>
                  'tool' in entry && entry.tool === 'stamp' ? (
                    <Menu key={entry.id} positioning={{ position: 'after', align: 'start', offset: 8 }}>
                      <MenuTrigger disableButtonEnhancement>
                        <MenuItem icon={entry.icon} secondaryContent={isActive(entry) ? <Checkmark20Regular /> : undefined}>
                          {entry.label}
                        </MenuItem>
                      </MenuTrigger>
                      <MenuPopover>
                        <MenuList>
                          {STAMPS.map((name) => (
                            <MenuItem
                              key={name}
                              secondaryContent={isActive(entry) && name === stamp ? <Checkmark20Regular /> : undefined}
                              onClick={() => {
                                setStamp(name)
                                pick(group, entry)
                              }}
                            >
                              {name}
                            </MenuItem>
                          ))}
                        </MenuList>
                      </MenuPopover>
                    </Menu>
                  ) : (
                    <MenuItem
                      key={entry.id}
                      icon={entry.icon}
                      secondaryContent={isActive(entry) ? <Checkmark20Regular /> : undefined}
                      onClick={() => pick(group, entry)}
                    >
                      {entry.label}
                    </MenuItem>
                  )
                )}
              </MenuList>
            </MenuPopover>
          </Menu>
        )
      })}

      <Menu positioning={{ position: 'after', align: 'end', offset: 8 }}>
        <MenuTrigger disableButtonEnhancement>
          <Tooltip content="More tools" relationship="label" positioning="after">
            <button type="button" className={styles.tile} aria-label="More tools" onMouseDown={keepFocus}>
              <MoreHorizontal20Regular />
            </button>
          </Tooltip>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            {MORE.map((item) => (
              <MenuItem
                key={item.label}
                icon={item.icon}
                secondaryContent={view.mode === item.mode ? <Checkmark20Regular /> : undefined}
                onClick={() => {
                  patchView(tabId, { panTool: false })
                  enterMode(tabId, item.mode, item.tool)
                }}
              >
                {item.label}
              </MenuItem>
            ))}
          </MenuList>
        </MenuPopover>
      </Menu>

      {showOptions && (
        <>
          <div className={styles.divider} />
          <Tooltip
            content={view.pinTool ? 'Tool stays selected. Click to go back to Select after each use.' : 'Keep this tool selected'}
            relationship="label"
            positioning="after"
          >
            <button
              type="button"
              className={styles.tile}
              aria-label="Keep this tool selected"
              aria-pressed={view.pinTool}
              style={view.pinTool ? { color: tokens.colorBrandForeground1 } : undefined}
              onMouseDown={keepFocus}
              onClick={() => patchView(tabId, { pinTool: !view.pinTool })}
            >
              {view.pinTool ? <Pin20Filled /> : <Pin20Regular />}
            </button>
          </Tooltip>
          {COLOR_TOOLS.includes(current) && (
            <Popover positioning={{ position: 'after', align: 'start', offset: 8 }}>
              <PopoverTrigger disableButtonEnhancement>
                <button type="button" className={styles.tile} aria-label="Colour" onMouseDown={keepFocus}>
                  <span className={styles.dot} style={{ backgroundColor: style.color }} />
                </button>
              </PopoverTrigger>
              <PopoverSurface>
                <div className={styles.swatches}>
                  {PALETTE.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      aria-label={`Colour ${swatch}`}
                      className={mergeClasses(styles.swatch, style.color.toLowerCase() === swatch.toLowerCase() && styles.swatchActive)}
                      style={{ backgroundColor: swatch }}
                      onMouseDown={keepFocus}
                      onClick={() => setStyle(current, { color: swatch })}
                    />
                  ))}
                </div>
              </PopoverSurface>
            </Popover>
          )}
          {(sized || texty) && (
            <Popover positioning={{ position: 'after', align: 'start', offset: 8 }}>
              <PopoverTrigger disableButtonEnhancement>
                <button type="button" className={styles.tile} aria-label={sized ? 'Line thickness' : 'Text size'} onMouseDown={keepFocus}>
                  <LineThickness20Regular />
                </button>
              </PopoverTrigger>
              <PopoverSurface>
                <div className={styles.options}>
                  {sized &&
                    WIDTHS.map((width) => (
                      <button
                        key={width}
                        type="button"
                        className={mergeClasses(styles.widthRow, style.width === width && styles.widthRowOn)}
                        onMouseDown={keepFocus}
                        onClick={() => setStyle(current, { width })}
                      >
                        <span className={styles.stroke} style={{ height: `${Math.max(1, width)}px` }} />
                        <Text size={200}>{width} pt</Text>
                      </button>
                    ))}
                  {texty && (
                    <Select
                      size="small"
                      aria-label="Font size"
                      value={String(style.fontSize)}
                      onChange={(_event, data) => setStyle(current, { fontSize: Number(data.value) })}
                    >
                      {FONT_SIZES.map((size) => (
                        <option key={size} value={size}>
                          {size} pt
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              </PopoverSurface>
            </Popover>
          )}
        </>
      )}
    </div>
  )
}
