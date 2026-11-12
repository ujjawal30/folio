import { useMemo, useRef, useState } from 'react'
import { Button, Input, makeStyles, mergeClasses, Text, tokens, Tooltip } from '@fluentui/react-components'
import {
  ArrowRedo20Regular,
  ArrowUndo20Regular,
  Headphones20Regular,
  Print20Regular,
  Save20Regular,
  Search20Regular
} from '@fluentui/react-icons'
import { visibleTools } from '@shared/tools'
import { ToolIcon } from '../tools/toolIcons'
import { getCommand, isEnabled, runCommand, useCommandContext } from '../commands/registry'
import { enterMode, launchTool, openSearch, runSearch } from '../store/actions'
import { useMarkup } from '../store/markup'
import { useReadAloud } from '../store/readAloud'
import { useWorkspace, type LeftPanelId } from '../store/workspace'
import { layout, surfaces } from '../theme/surfaces'

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    alignItems: 'center',
    flexShrink: 0,
    height: `${layout.commandBarHeight}px`,
    boxSizing: 'border-box',
    padding: `0 ${tokens.spacingHorizontalS}`,
    gap: tokens.spacingHorizontalXXS,
    backgroundColor: surfaces.command,
    borderBottom: `1px solid ${surfaces.stroke}`
  },
  tab: {
    position: 'relative',
    height: '100%',
    padding: `0 ${tokens.spacingHorizontalM}`,
    border: 'none',
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground2,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    cursor: 'pointer',
    ':hover': { color: tokens.colorNeutralForeground1, backgroundColor: surfaces.hover }
  },
  tabActive: {
    color: tokens.colorNeutralForeground1,
    fontWeight: tokens.fontWeightSemibold,
    '::after': {
      content: '""',
      position: 'absolute',
      left: tokens.spacingHorizontalM,
      right: tokens.spacingHorizontalM,
      bottom: 0,
      height: '2px',
      borderRadius: '2px',
      backgroundColor: tokens.colorBrandForeground1
    }
  },
  divider: { width: '1px', height: '22px', margin: `0 ${tokens.spacingHorizontalS}`, backgroundColor: surfaces.stroke },
  spacer: { flex: 1 },
  find: { position: 'relative' },
  findInput: { width: '240px' },
  results: {
    position: 'absolute',
    top: 'calc(100% + 4px)',
    right: 0,
    zIndex: 40,
    width: '320px',
    padding: tokens.spacingVerticalXS,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${surfaces.stroke}`,
    boxShadow: tokens.shadow16
  },
  result: {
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
    '& svg': { flexShrink: 0 }
  },
  resultTool: { width: '20px', height: '20px', display: 'grid', placeItems: 'center', '& svg': { width: '20px', height: '20px' } },
  group: { display: 'block', padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`, color: tokens.colorNeutralForeground3 }
})

const PANELS: { id: LeftPanelId; label: string }[] = [
  { id: 'alltools', label: 'All tools' },
  { id: 'edit', label: 'Edit' },
  { id: 'convert', label: 'Convert' },
  { id: 'esign', label: 'E-Sign' }
]

/** The row under the tabs in a document: tool panel tabs, undo and redo, "Find text or tools", and the document actions. */
export function CommandBar({
  tabId,
  landing
}: {
  tabId: string
  /** On a tool page with no file: the tab to show as current, and what choosing a tab does (there is no panel state to change). */
  landing?: { active: LeftPanelId | null; open(panel: LeftPanelId): void }
}): React.JSX.Element {
  const styles = useStyles()
  const ctx = useCommandContext()
  const viewPanel = useWorkspace((s) => s.views[tabId]?.leftPanel ?? null)
  const leftPanel = landing ? landing.active : viewPanel
  const patchView = useWorkspace((s) => s.patchView)
  const dirty = useMarkup((s) => s.docs[tabId]?.dirty ?? false)
  const reading = useReadAloud((s) => s.tabId === tabId)
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const needle = text.trim().toLowerCase()
  const matchingTools = useMemo(
    () => (needle === '' ? [] : visibleTools().filter((tool) => `${tool.title} ${tool.description}`.toLowerCase().includes(needle)).slice(0, 6)),
    [needle]
  )

  const find = (): void => {
    // With no document there is nothing to search; the box then only finds tools.
    if (needle === '' || !ctx.hasDocument) return
    openSearch(tabId)
    runSearch(tabId, text.trim(), false)
    setFocused(false)
    inputRef.current?.blur()
  }

  const action = (id: string, icon: React.ReactElement, label: string, extra?: { active?: boolean; primary?: boolean }): React.JSX.Element => {
    const command = getCommand(id)
    const enabled = command ? isEnabled(command, ctx) : false
    return (
      <Tooltip content={command?.shortcut ? `${label} (${command.shortcut})` : label} relationship="label">
        <Button
          appearance={extra?.primary ? 'primary' : extra?.active ? 'secondary' : 'subtle'}
          icon={icon}
          disabled={!enabled}
          aria-pressed={extra?.active}
          onClick={() => runCommand(id, ctx)}
        />
      </Tooltip>
    )
  }

  return (
    <div className={styles.bar} role="toolbar" aria-label="Document commands">
      {PANELS.map((panel) => (
        <button
          key={panel.id}
          type="button"
          className={mergeClasses(styles.tab, leftPanel === panel.id && styles.tabActive)}
          aria-pressed={leftPanel === panel.id}
          onClick={() => {
            if (landing) landing.open(panel.id)
            // The Edit tab starts editing: the page's text and objects can be clicked at once, as in Acrobat.
            else if (panel.id === 'edit' && leftPanel !== 'edit') enterMode(tabId, 'edit', 'edit-text')
            else patchView(tabId, { leftPanel: leftPanel === panel.id ? null : panel.id })
          }}
        >
          {panel.label}
        </button>
      ))}
      <span className={styles.divider} />
      {action('edit.undo', <ArrowUndo20Regular />, 'Undo')}
      {action('edit.redo', <ArrowRedo20Regular />, 'Redo')}

      <div className={styles.spacer} />

      <div className={styles.find}>
        <Input
          ref={inputRef}
          className={styles.findInput}
          contentAfter={<Search20Regular />}
          placeholder="Find text or tools"
          aria-label="Find text or tools"
          value={text}
          onChange={(_event, data) => setText(data.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              find()
            } else if (event.key === 'Escape') {
              setText('')
              inputRef.current?.blur()
            }
          }}
        />
        {focused && needle !== '' && (
          // mousedown must not blur the box before the click lands.
          <div className={styles.results} role="listbox" onMouseDown={(event) => event.preventDefault()}>
            {ctx.hasDocument && (
              <button type="button" className={styles.result} role="option" onClick={find}>
                <Search20Regular />
                <Text>
                  Find “{text.trim()}” in this document
                </Text>
              </button>
            )}
            {matchingTools.length > 0 && (
              <Text className={styles.group} size={200} weight="semibold">
                TOOLS
              </Text>
            )}
            {matchingTools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                className={styles.result}
                role="option"
                onClick={() => {
                  setText('')
                  setFocused(false)
                  inputRef.current?.blur()
                  launchTool(tool.id)
                }}
              >
                <span className={styles.resultTool} style={{ color: tool.accent }}>
                  <ToolIcon id={tool.id} />
                </span>
                <Text>{tool.title}</Text>
              </button>
            ))}
          </div>
        )}
      </div>
      {action('view.readAloud', <Headphones20Regular />, reading ? 'Stop reading aloud' : 'Read aloud', { active: reading })}
      <span className={styles.divider} />
      {action('file.save', <Save20Regular />, 'Save', { primary: dirty })}
      {action('file.print', <Print20Regular />, 'Print')}
    </div>
  )
}
