import { useState } from 'react'
import { Button, makeStyles, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Radio, RadioGroup, Text, tokens, Tooltip } from '@fluentui/react-components'
import { DocumentAdd20Regular, Dismiss20Regular, MoreHorizontal20Regular } from '@fluentui/react-icons'
import { runCommand } from '../../commands/registry'
import { insertBlankPages } from '../../store/pages'
import { commitText } from '../../store/textedit'
import { toolById, visibleTools, type ToolDefinition } from '@shared/tools'
import { ToolIcon } from '../../tools/toolIcons'
import { launchTool } from '../../store/actions'
import { useWorkspace } from '../../store/workspace'
import { layout, surfaces } from '../../theme/surfaces'
import { CommentsPanel } from '../CommentsPanel'
import { FieldsPanel } from '../FieldsPanel'
import { OutlinePanel } from '../OutlinePanel'
import { ThumbnailPanel } from '../ThumbnailPanel'
import { ToolPanel } from './ToolPanel'
import { ExportForm } from './ExportForm'
import { FillSignTools } from './FillSignTools'
import { SignatureList } from './SignatureList'

const useStyles = makeStyles({
  left: {
    width: `${layout.leftPanelWidth}px`,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    overflowY: 'auto',
    backgroundColor: surfaces.panel,
    borderRight: `1px solid ${surfaces.stroke}`
  },
  // The heading stays at the top of the panel while the list under it scrolls.
  header: { position: 'sticky', top: 0, zIndex: 2, backgroundColor: surfaces.panel, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalS}` },
  tool: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    border: 'none',
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  toolIcon: { width: '24px', height: '24px', display: 'grid', placeItems: 'center', '& svg': { width: '24px', height: '24px' } },
  convert: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalM}` },
  sectionTitle: { color: tokens.colorNeutralForeground3, letterSpacing: '0.04em' },
  right: {
    position: 'relative',
    width: `${layout.rightPanelWidth}px`,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    backgroundColor: surfaces.panel,
    borderLeft: `1px solid ${surfaces.stroke}`
  },
  pagesHeader: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}` },
  grow: { flex: 1 }
})

/** R15: the whole tool list; the panel scrolls. */
function AllToolsPanel({ onClose }: { onClose: () => void }): React.JSX.Element {
  const styles = useStyles()
  const tools = visibleTools()
  return (
    <aside className={styles.left} aria-label="All tools">
      <div className={styles.header}>
        <Text weight="semibold" size={400}>
          All tools
        </Text>
        <Button appearance="subtle" size="small" icon={<Dismiss20Regular />} aria-label="Close panel" onClick={onClose} />
      </div>
      {tools.map((tool) => (
        <button key={tool.id} className={styles.tool} onClick={() => launchTool(tool.id)}>
          <span className={styles.toolIcon} style={{ color: tool.accent }}>
            <ToolIcon id={tool.id} />
          </span>
          {tool.title}
        </button>
      ))}
    </aside>
  )
}

const asPanel = (id: string, title: string, patch?: Partial<ToolDefinition>): ToolDefinition => ({ ...(toolById(id) as ToolDefinition), title, ...patch })

/** The left side of a document: whichever tool panel the command bar's tabs opened. */
export function LeftPanelHost({ tabId }: { tabId: string }): React.JSX.Element | null {
  const panel = useWorkspace((s) => s.views[tabId]?.leftPanel)
  const patchView = useWorkspace((s) => s.patchView)
  if (!panel) return null
  const close = (): void => patchView(tabId, { leftPanel: null })

  if (panel === 'alltools') return <AllToolsPanel onClose={close} />
  if (panel === 'edit') {
    // Closing the Edit panel ends editing: what is being typed is written first.
    const closeEdit = (): void => {
      void commitText().then((done) => {
        if (!done) return
        if (useWorkspace.getState().views[tabId]?.mode === 'edit') patchView(tabId, { mode: 'view', tool: 'select' })
        close()
      })
    }
    return <ToolPanel key="edit" tool={asPanel('edit', 'Edit')} onClose={closeEdit} />
  }
  if (panel === 'convert') {
    return (
      <ToolPanel
        key="convert"
        tool={asPanel('export', 'Convert', { panel: [{ title: 'OTHER OPTIONS', items: toolById('export')?.panel?.[1]?.items ?? [] }] })}
        onClose={close}
        intro={<ExportForm tabId={tabId} />}
      />
    )
  }
  if (panel !== 'esign') {
    const tool = toolById(panel)
    if (!tool?.panel) return null
    return <ToolPanel key={tool.id} tool={tool} onClose={close} onBack={() => patchView(tabId, { leftPanel: 'alltools' })} />
  }
  return (
    <ToolPanel
      key="esign"
      tool={asPanel('fill-sign', 'E-Sign', {
        panel: [
          { title: 'OTHER OPTIONS', items: [{ command: 'sign.digital' }, { command: 'sign.validate' }, { command: 'tool.prepare-form' }] }
        ]
      })}
      onClose={close}
      intro={
        <>
          <FillSignTools tabId={tabId} />
          <SignatureList tabId={tabId} hasDocument />
        </>
      }
    />
  )
}

const TITLES = { comments: 'Comments', bookmarks: 'Bookmarks', pages: 'Pages', fields: 'Fields' } as const

/** The right side of a document: Comments, Bookmarks or Pages, between the page and the rail. */
export function RightPanelHost({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const panel = useWorkspace((s) => s.views[tabId]?.rightPanel)
  const patchView = useWorkspace((s) => s.patchView)
  if (!panel) return null
  const close = (): void => patchView(tabId, { rightPanel: null })
  return (
    <aside className={styles.right} aria-label={TITLES[panel]}>
      {panel === 'pages' && (
        <div className={styles.pagesHeader}>
          <Button appearance="subtle" size="small" icon={<Dismiss20Regular />} aria-label="Close Pages" onClick={close} />
          <Text weight="semibold" size={400} className={styles.grow}>
            Pages
          </Text>
          <Tooltip content="Insert a blank page after this one" relationship="label">
            <Button
              appearance="subtle"
              size="small"
              icon={<DocumentAdd20Regular />}
              aria-label="Insert a blank page"
              onClick={() => void insertBlankPages(tabId, useWorkspace.getState().views[tabId]?.currentPage ?? 0)}
            />
          </Tooltip>
          <Menu>
            <MenuTrigger disableButtonEnhancement>
              <Button appearance="subtle" size="small" icon={<MoreHorizontal20Regular />} aria-label="More page options" />
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                <MenuItem onClick={() => runCommand('pages.organize')}>Organize pages</MenuItem>
                <MenuItem onClick={() => runCommand('pages.insertFromFile')}>Insert pages from a file…</MenuItem>
                <MenuItem onClick={() => runCommand('pages.extract')}>Extract pages…</MenuItem>
                <MenuItem onClick={() => runCommand('pages.split')}>Split document…</MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
        </div>
      )}
      {panel === 'pages' && <ThumbnailPanel tabId={tabId} embedded />}
      {panel === 'comments' && <CommentsPanel tabId={tabId} embedded onClose={close} />}
      {panel === 'bookmarks' && <OutlinePanel tabId={tabId} embedded onClose={close} />}
      {panel === 'fields' && <FieldsPanel tabId={tabId} onClose={close} />}
    </aside>
  )
}
