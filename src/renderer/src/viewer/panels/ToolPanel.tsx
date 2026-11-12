import { useEffect, useState } from 'react'
import { Button, makeStyles, mergeClasses, Text, tokens, Tooltip } from '@fluentui/react-components'
import {
  ArrowLeft20Regular,
  ArrowMinimize20Regular,
  Attach20Regular,
  Link20Regular,
  PaintBucket20Regular,
  RectangleLandscape20Regular,
  ChevronDown20Regular,
  ChevronRight20Regular,
  Broom20Regular,
  Dismiss20Regular,
  DocumentHeaderFooter20Regular,
  Drop20Regular,
  Eraser20Regular,
  LockClosed20Regular,
  NumberSymbol20Regular,
  Search20Regular,
  Tag20Regular
} from '@fluentui/react-icons'
import type { PanelFormId, ToolDefinition } from '@shared/tools'
import { CommandIcon } from '../../commands/icons'
import { getCommand, isEnabled, runCommand, useCommandContext } from '../../commands/registry'
import { useWorkspace } from '../../store/workspace'
import { surfaces, layout } from '../../theme/surfaces'
import type { ToolMode } from '../markupTools'
import { ModeOptions } from './ModeOptions'
import { OrganizePanelOptions } from './OrganizePanel'
import { ToolForm } from './ToolForms'

const useStyles = makeStyles({
  panel: {
    width: `${layout.leftPanelWidth}px`,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    overflowY: 'auto',
    backgroundColor: surfaces.panel,
    borderRight: `1px solid ${surfaces.stroke}`
  },
  // The heading (back arrow, title, close) stays at the top of the panel while the rest scrolls.
  header: {
    position: 'sticky',
    top: 0,
    zIndex: 2,
    backgroundColor: surfaces.panel,
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalS}`
  },
  title: { flex: 1, minWidth: 0, paddingLeft: tokens.spacingHorizontalXS },
  section: { padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}` },
  sectionTitle: {
    display: 'block',
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    color: tokens.colorNeutralForeground3,
    letterSpacing: '0.04em'
  },
  item: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    ':active': { backgroundColor: surfaces.pressed }
  },
  itemOn: { backgroundColor: surfaces.selected, color: tokens.colorBrandForeground1, fontWeight: tokens.fontWeightSemibold },
  itemDisabled: {
    color: tokens.colorNeutralForegroundDisabled,
    cursor: 'default',
    ':hover': { backgroundColor: 'transparent' },
    ':active': { backgroundColor: 'transparent' }
  },
  chevron: { marginLeft: 'auto', display: 'grid' }
})

/** The mode a tool's panel hosts the options of (see MODE_PANEL in the workspace store). */
const MODE_OF_TOOL: Record<string, ToolMode> = { redact: 'redact', measure: 'measure', edit: 'edit', 'prepare-form': 'form', certificates: 'sign' }

/** A command that starts a mode or tool shows as pressed while that mode or tool is on. */
const COMMAND_TOOL: Record<string, { mode: ToolMode; tool?: string }> = {
  'redact.mark': { mode: 'redact' },
  'edit.text': { mode: 'edit', tool: 'edit-text' },
  'edit.addText': { mode: 'edit', tool: 'edit-add-text' },
  'measure.distance': { mode: 'measure', tool: 'measure-distance' },
  'measure.perimeter': { mode: 'measure', tool: 'measure-perimeter' },
  'measure.area': { mode: 'measure', tool: 'measure-area' }
}
const isCommandOn = (command: string, mode: ToolMode, tool: string): boolean => {
  const entry = COMMAND_TOOL[command]
  return !!entry && entry.mode === mode && (entry.tool === undefined || entry.tool === tool)
}

const FORM_ICONS: Record<PanelFormId, React.ReactElement> = {
  'header-footer': <DocumentHeaderFooter20Regular />,
  watermark: <Drop20Regular />,
  bates: <NumberSymbol20Regular />,
  link: <Link20Regular />,
  button: <RectangleLandscape20Regular />,
  attach: <Attach20Regular />,
  background: <PaintBucket20Regular />,
  compress: <ArrowMinimize20Regular />,
  stamp: <Tag20Regular />,
  protect: <LockClosed20Regular />,
  sanitize: <Broom20Regular />,
  'redact-find': <Search20Regular />,
  'redact-apply': <Eraser20Regular />
}

/**
 * A tool's left panel: the sections of commands and in-place forms that the tool registry lists for it. `onBack`
 * (the arrow before the title) returns to the tool list.
 */
export function ToolPanel({
  tool,
  onClose,
  onBack,
  intro
}: {
  tool: ToolDefinition
  onClose?: () => void
  onBack?: () => void
  /** Shown between the header and the sections, for a panel with controls of its own (Convert's format list). */
  intro?: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  const ctx = useCommandContext()
  const mode = MODE_OF_TOOL[tool.id]
  const [open, setOpen] = useState<Set<string>>(
    () => new Set((tool.panel ?? []).flatMap((section) => section.items.filter((item) => item.open && item.form).map((item) => item.form!)))
  )

  // A command that wants a form shown (for example Protect Using Password in the menu) names it in the view.
  const wanted = useWorkspace((s) => s.views[s.activeTabId]?.openForm ?? null)
  useEffect(() => {
    if (!wanted) return
    const here = (tool.panel ?? []).some((section) => section.items.some((item) => item.form === wanted))
    if (!here) return
    setOpen((current) => new Set(current).add(wanted))
    useWorkspace.getState().patchView(useWorkspace.getState().activeTabId, { openForm: null })
  }, [wanted, tool])

  const toggle = (form: string): void =>
    setOpen((current) => {
      const next = new Set(current)
      if (next.has(form)) next.delete(form)
      else next.add(form)
      return next
    })

  return (
    <aside className={styles.panel} aria-label={tool.title}>
      <div className={styles.header}>
        {onBack && (
          <Tooltip content="All tools" relationship="label">
            <Button appearance="subtle" size="small" icon={<ArrowLeft20Regular />} aria-label="Back to all tools" onClick={onBack} />
          </Tooltip>
        )}
        <Text className={styles.title} weight="semibold" size={400}>
          {tool.title}
        </Text>
        {onClose && <Button appearance="subtle" size="small" icon={<Dismiss20Regular />} aria-label="Close panel" onClick={onClose} />}
      </div>
      {intro}
      {mode && ctx.hasDocument && ctx.view?.mode === mode && <ModeOptions tabId={ctx.tabId} mode={mode} />}
      {tool.id === 'organize' && <OrganizePanelOptions tabId={ctx.tabId} hasDocument={ctx.hasDocument} />}
      {(tool.panel ?? []).map((section, index) => (
        <div key={index} className={styles.section}>
          {section.title && (
            <Text className={styles.sectionTitle} size={200} weight="semibold">
              {section.title}
            </Text>
          )}
          {section.items.map((item) => {
            if (item.form) {
              const expanded = ctx.hasDocument && open.has(item.form)
              return (
                <div key={item.form}>
                  <button
                    className={mergeClasses(styles.item, !ctx.hasDocument && styles.itemDisabled)}
                    disabled={!ctx.hasDocument}
                    aria-expanded={expanded}
                    onClick={() => toggle(item.form!)}
                  >
                    {FORM_ICONS[item.form]}
                    {item.label}
                    <span className={styles.chevron}>{expanded ? <ChevronDown20Regular /> : <ChevronRight20Regular />}</span>
                  </button>
                  {expanded && <ToolForm id={item.form} tabId={ctx.tabId} />}
                </div>
              )
            }
            const command = item.command ? getCommand(item.command) : undefined
            if (!command || !item.command) return null
            const enabled = isEnabled(command, ctx)
            const on = ctx.view ? isCommandOn(item.command, ctx.view.mode, ctx.view.tool) : false
            return (
              <button
                key={item.command}
                className={mergeClasses(styles.item, !enabled && styles.itemDisabled, on && styles.itemOn)}
                disabled={!enabled}
                aria-pressed={on || undefined}
                onClick={() => runCommand(item.command!, ctx)}
              >
                <CommandIcon command={item.command} />
                {item.label ?? command.label}
              </button>
            )
          })}
        </div>
      ))}
    </aside>
  )
}
