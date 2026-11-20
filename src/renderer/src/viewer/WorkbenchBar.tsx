import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button, makeStyles, mergeClasses, Menu, MenuList, MenuPopover, MenuTrigger, tokens, Tooltip } from '@fluentui/react-components'
import {
  ArrowExport20Regular,
  ArrowRedo20Regular,
  ArrowUndo20Regular,
  DocumentMultiple20Regular,
  DocumentSignature20Regular,
  Edit20Regular,
  Eye20Regular,
  Highlight20Regular,
  MoreHorizontal20Regular,
  PanelRight20Regular,
  Print20Regular,
  Save20Regular,
  Search20Regular,
  ShieldLock20Regular
} from '@fluentui/react-icons'
import { MODES, type WorkbenchModeId } from '../commands/modes'
import type { MenuNode } from '../commands/menus'
import { getCommand, isEnabled, runCommand, useCommandContext } from '../commands/registry'
import { useMarkup } from '../store/markup'
import { setWorkbench, WORKBENCH_OF_MODE, workbenchOfPanel } from '../store/workbench'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { motion, radius } from '../theme/tokens'
import { MenuTree } from '../shell/MenuTree'
import { openPalette } from '../store/palette'
import { Kbd } from '../ui/index'
import { ModeStrip } from './ModeStrip'

const BAR_HEIGHT = 48
/** Under this width only the chosen mode keeps its label (the others show their icon), so the tools get the room. */
const COMPACT_BELOW = 1560

const MODE_ICONS: Record<WorkbenchModeId, React.ReactElement> = {
  read: <Eye20Regular />,
  annotate: <Highlight20Regular />,
  edit: <Edit20Regular />,
  forms: <DocumentSignature20Regular />,
  pages: <DocumentMultiple20Regular />,
  protect: <ShieldLock20Regular />,
  convert: <ArrowExport20Regular />
}

/** What the "more" button at the right end offers: the rest of the document actions. */
const MORE_MENU: MenuNode[] = [
  { kind: 'item', command: 'file.saveAs' },
  { kind: 'divider' },
  { kind: 'item', command: 'edit.copy' },
  { kind: 'item', command: 'edit.findNext' },
  { kind: 'item', command: 'edit.findPrevious' },
  { kind: 'divider' },
  { kind: 'item', command: 'file.properties' },
  { kind: 'item', command: 'file.preferences' }
]

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    height: `${BAR_HEIGHT}px`,
    flexShrink: 0,
    boxSizing: 'border-box',
    padding: `0 ${tokens.spacingHorizontalS}`,
    backgroundColor: surfaces.chrome,
    borderBottom: `1px solid ${surfaces.stroke}`
  },
  tabs: { display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 },
  tab: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    height: '34px',
    padding: `0 ${tokens.spacingHorizontalM}`,
    border: 'none',
    borderRadius: radius.control,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground2,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    transitionProperty: 'background-color',
    transitionDuration: motion.fast,
    ':hover': { backgroundColor: surfaces.hover, color: tokens.colorNeutralForeground1 },
    '& svg': { flexShrink: 0 }
  },
  tabCompact: { padding: 0, width: '36px', justifyContent: 'center' },
  tabOn: {
    backgroundColor: surfaces.selected,
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightSemibold,
    '::after': { content: '""', position: 'absolute', left: '10px', right: '10px', bottom: '1px', height: '2px', borderRadius: '2px', backgroundColor: tokens.colorBrandBackground },
    '& svg': { color: tokens.colorBrandForeground1 }
  },
  divider: { flexShrink: 0, width: '1px', height: '24px', margin: `0 ${tokens.spacingHorizontalS}`, backgroundColor: surfaces.stroke },
  end: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXXS, flexShrink: 0 },
  search: { width: '250px', justifyContent: 'flex-start', color: tokens.colorNeutralForeground3 },
  searchText: { flex: 1, textAlign: 'left', fontWeight: tokens.fontWeightRegular }
})

/**
 * The toolbar of a document, one row: the seven modes at the left (Read, Annotate, Edit, Forms & Sign,
 * Pages, Protect, Convert), the tools of the chosen mode beside them, and the document actions at the right (Find,
 * Undo, Redo, Save, Print and more).
 * Choosing a mode is `setWorkbench`; starting a tool or opening a tool panel moves the bar to the mode that tool is in.
 */
export function WorkbenchBar({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const ctx = useCommandContext()
  const view = useWorkspace((s) => s.views[tabId])
  const patchView = useWorkspace((s) => s.patchView)
  const dirty = useMarkup((s) => s.docs[tabId]?.dirty ?? false)
  const [width, setWidth] = useState(10_000)
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = (): void => setWidth(element.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const mode = view?.mode
  const panel = view?.leftPanel
  const workbench = view?.workbench
  // Starting a tool, or opening its panel from anywhere (a menu, the Find box, a command), shows the mode it belongs to.
  useEffect(() => {
    const target = mode ? WORKBENCH_OF_MODE[mode] : undefined
    if (target && target !== workbench) patchView(tabId, { workbench: target })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])
  useEffect(() => {
    const target = panel ? workbenchOfPanel(panel) : undefined
    if (target && target !== workbench) patchView(tabId, { workbench: target })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel])

  if (!view) return null
  const current = MODES.find((candidate) => candidate.id === view.workbench) ?? MODES[0]
  const compact = width < COMPACT_BELOW
  const dockOpen = !!view.leftPanel || view.inspectorOpen

  const action = (id: string, icon: React.ReactElement, label: string, primary = false): React.JSX.Element => {
    const command = getCommand(id)
    const enabled = command ? isEnabled(command, ctx) : false
    return (
      <Tooltip content={command?.shortcut ? `${label} (${command.shortcut})` : label} relationship="label">
        <Button appearance={primary ? 'primary' : 'subtle'} icon={icon} disabled={!enabled} aria-label={label} onClick={() => runCommand(id, ctx)} />
      </Tooltip>
    )
  }

  const moveFocus = (event: React.KeyboardEvent<HTMLElement>): void => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    const tabs = Array.from(event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])
    const at = tabs.indexOf(event.currentTarget)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (at + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    event.preventDefault()
    tabs[next]?.focus()
  }

  return (
    <div ref={ref} className={styles.bar} data-frame="workbench">
      <div className={styles.tabs} role="tablist" aria-label="Modes">
        {MODES.map((candidate, index) => {
          const selected = candidate.id === view.workbench
          return (
            <Tooltip key={candidate.id} content={`${candidate.label} (Alt+${index + 1})`} relationship="label">
              <button
                type="button"
                role="tab"
                data-mode={candidate.id}
                aria-selected={selected}
                aria-label={candidate.label}
                tabIndex={selected ? 0 : -1}
                className={mergeClasses(styles.tab, compact && !selected && styles.tabCompact, selected && styles.tabOn)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void setWorkbench(tabId, candidate.id)}
                onKeyDown={moveFocus}
              >
                {MODE_ICONS[candidate.id]}
                {(!compact || selected) && candidate.label}
              </button>
            </Tooltip>
          )
        })}
      </div>
      <span className={styles.divider} role="separator" aria-orientation="vertical" />
      <ModeStrip key={current.id} tabId={tabId} mode={current} />
      <div className={styles.end}>
        <Tooltip content="Search commands, tools, files and pages (Ctrl+K)" relationship="label">
          <Button
            className={compact ? undefined : styles.search}
            appearance={compact ? 'subtle' : 'outline'}
            icon={<Search20Regular />}
            aria-label="Search and commands"
            onClick={() => openPalette()}
          >
            {!compact && (
              <>
                <span className={styles.searchText}>Search or run a command</span>
                <Kbd keys="Ctrl+K" />
              </>
            )}
          </Button>
        </Tooltip>
        {action('edit.undo', <ArrowUndo20Regular />, 'Undo')}
        {action('edit.redo', <ArrowRedo20Regular />, 'Redo')}
        {action('file.save', <Save20Regular />, 'Save', dirty)}
        {action('file.print', <Print20Regular />, 'Print')}
        <Tooltip content={dockOpen ? 'Hide the side panel' : 'Show document details'} relationship="label">
          <Button
            appearance={dockOpen ? 'secondary' : 'subtle'}
            icon={<PanelRight20Regular />}
            aria-label="Document details"
            aria-pressed={dockOpen}
            onClick={() => patchView(tabId, dockOpen ? { leftPanel: null, inspectorOpen: false } : { inspectorOpen: true })}
          />
        </Tooltip>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Tooltip content="More" relationship="label">
              <Button appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label="More document actions" />
            </Tooltip>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuTree nodes={MORE_MENU} ctx={ctx} />
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
    </div>
  )
}

