import { useEffect, useMemo, useRef, useState } from 'react'
import { makeStyles, mergeClasses, Text, tokens } from '@fluentui/react-components'
import { Search20Regular } from '@fluentui/react-icons'
import { useCommandContext } from '../commands/registry'
import { getEngine } from '../engine/pdfiumEngine'
import { closePalette, recentCommandIds, rememberCommand, usePalette } from '../store/palette'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { elevation, radius } from '../theme/tokens'
import { Kbd } from '../ui/index'
import { buildPaletteItems, flattenOutline, SECTIONS, type FlatBookmark, type PaletteItem } from './items'

const useStyles = makeStyles({
  scrim: { position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'flex-start', paddingTop: '10vh', backgroundColor: 'rgba(0, 0, 0, 0.32)' },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    width: '620px',
    maxWidth: '92vw',
    maxHeight: '70vh',
    overflow: 'hidden',
    borderRadius: radius.hero,
    backgroundColor: surfaces.card,
    border: `1px solid ${surfaces.stroke}`,
    boxShadow: elevation.dialog
  },
  inputRow: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`, borderBottom: `1px solid ${surfaces.stroke}`, color: tokens.colorNeutralForeground3 },
  input: { flex: 1, minWidth: 0, border: 'none', outlineStyle: 'none', backgroundColor: 'transparent', color: tokens.colorNeutralForeground1, fontFamily: 'inherit', fontSize: tokens.fontSizeBase400 },
  list: { flex: 1, minHeight: 0, overflowY: 'auto', padding: tokens.spacingVerticalXS },
  heading: { display: 'block', padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalXXS}`, color: tokens.colorNeutralForeground3, textTransform: 'uppercase', letterSpacing: '0.06em' },
  row: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`, borderRadius: radius.control, cursor: 'pointer' },
  rowOn: { backgroundColor: surfaces.selected },
  rowOff: { color: tokens.colorNeutralForegroundDisabled },
  icon: { display: 'inline-grid', placeItems: 'center', width: '20px', height: '20px', flexShrink: 0, '& svg': { width: '20px', height: '20px' } },
  text: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 },
  oneLine: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  detail: { color: tokens.colorNeutralForeground3 },
  note: { padding: tokens.spacingVerticalL, textAlign: 'center', color: tokens.colorNeutralForeground3 },
  footer: { display: 'flex', flexWrap: 'wrap', gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalL}`, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`, borderTop: `1px solid ${surfaces.stroke}`, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 }
})

/** The palette while it is showing. Mounted only then, so each opening starts fresh. */
function PaletteBody({ initial }: { initial: string }): React.JSX.Element {
  const styles = useStyles()
  const ctx = useCommandContext()
  const files = useWorkspace((s) => s.recents)
  const info = useWorkspace((s) => s.documents[ctx.tabId])
  const [query, setQuery] = useState(initial)
  const [index, setIndex] = useState(0)
  const [bookmarks, setBookmarks] = useState<FlatBookmark[] | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const before = useRef<Element | null>(document.activeElement)
  const recentCommands = useMemo(() => recentCommandIds(), [])
  const engineId = info?.engineId

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.setSelectionRange(initial.length, initial.length)
    const previous = before.current
    return () => {
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [initial])

  useEffect(() => {
    if (engineId === undefined) return setBookmarks(null)
    let current = true
    getEngine()
      .getOutline(engineId)
      .then((outline) => current && setBookmarks(flattenOutline(outline)))
      .catch(() => current && setBookmarks([]))
    return () => {
      current = false
    }
  }, [engineId])

  const { items, note } = buildPaletteItems({ query, ctx, files, recentCommands, bookmarks, pageCount: info?.pageCount ?? 0 })
  const selected = Math.min(index, Math.max(0, items.length - 1))

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${selected}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selected, query])

  const run = (item: PaletteItem | undefined): void => {
    if (!item || item.disabledReason) return
    if (item.key.startsWith('command:')) rememberCommand(item.key.slice('command:'.length))
    closePalette()
    // After the palette has gone and focus is back where it was, so the command starts from a clean place.
    setTimeout(item.run, 0)
  }

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'ArrowDown') setIndex((selected + 1) % Math.max(1, items.length))
    else if (event.key === 'ArrowUp') setIndex((selected - 1 + items.length) % Math.max(1, items.length))
    else if (event.key === 'Home') setIndex(0)
    else if (event.key === 'End') setIndex(Math.max(0, items.length - 1))
    else if (event.key === 'Enter') run(items[selected])
    else if (event.key === 'Escape') {
      // Esc closes the palette only; it must not also put away the tool or leave read mode behind it.
      event.stopPropagation()
      closePalette()
    } else return
    event.preventDefault()
  }

  let lastSection = ''
  return (
    <div className={styles.scrim} onMouseDown={(event) => event.target === event.currentTarget && closePalette()}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-label="Command palette" data-frame="palette">
        <div className={styles.inputRow}>
          <Search20Regular />
          <input
            ref={inputRef}
            className={styles.input}
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={items[selected] ? `palette-item-${selected}` : undefined}
            aria-label="Search commands, tools, files and pages"
            placeholder="Search commands, tools, files and pages"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setIndex(0)
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <div ref={listRef} id="palette-list" className={styles.list} role="listbox" aria-label="Results">
          {items.map((item, position) => {
            const heading = item.section !== lastSection ? SECTIONS.find((section) => section.id === item.section)?.title : undefined
            lastSection = item.section
            const off = !!item.disabledReason
            return (
              <div key={item.key}>
                {heading && (
                  <Text size={200} weight="semibold" className={styles.heading}>
                    {heading}
                  </Text>
                )}
                <div
                  id={`palette-item-${position}`}
                  role="option"
                  data-item={item.key}
                  data-index={position}
                  aria-selected={position === selected}
                  aria-disabled={off || undefined}
                  className={mergeClasses(styles.row, position === selected && styles.rowOn, off && styles.rowOff)}
                  onMouseMove={() => position !== selected && setIndex(position)}
                  onClick={() => run(item)}
                >
                  <span className={styles.icon}>{item.icon}</span>
                  <span className={styles.text}>
                    <Text className={styles.oneLine}>{item.title}</Text>
                    {(off || item.detail) && (
                      <Text size={200} className={mergeClasses(styles.oneLine, styles.detail)}>
                        {off ? item.disabledReason : item.detail}
                      </Text>
                    )}
                  </span>
                  {item.shortcut && <Kbd keys={item.shortcut} />}
                </div>
              </div>
            )
          })}
          {items.length === 0 && note && <div className={styles.note}>{note}</div>}
          {items.length > 0 && note && <div className={styles.note}>{note}</div>}
        </div>
        <div className={styles.footer}>
          <span>↑ ↓ to move, Enter to run, Esc to close</span>
          <span>
            <b>&gt;</b> commands · <b>@</b> bookmarks · <b>#</b> go to page · <b>/</b> search this document
          </span>
        </div>
      </div>
    </div>
  )
}

/** The command palette (Ctrl+K): one box for commands, tools, files, pages, bookmarks and settings. */
export function CommandPalette(): React.JSX.Element | null {
  const open = usePalette((s) => s.open)
  const initial = usePalette((s) => s.initial)
  if (!open) return null
  return <PaletteBody initial={initial} />
}
