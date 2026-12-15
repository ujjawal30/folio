import { Button, makeStyles, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Tooltip } from '@fluentui/react-components'
import { DocumentAdd20Regular, MoreHorizontal20Regular } from '@fluentui/react-icons'
import { runCommand } from '../../commands/registry'
import { insertBlankPages } from '../../store/pages'
import { commitText } from '../../store/textedit'
import { toolById, type ToolDefinition } from '@shared/tools'
import { useWorkspace } from '../../store/workspace'
import { layout, surfaces } from '../../theme/surfaces'
import { CommentsPanel } from '../CommentsPanel'
import { FieldsPanel } from '../FieldsPanel'
import { OutlinePanel } from '../OutlinePanel'
import { ThumbnailPanel } from '../ThumbnailPanel'
import { ToolPanel } from './ToolPanel'
import { ExportForm } from './ExportForm'
import { EXPORT_NAMES } from '../../store/export'
import { SignatureList } from './SignatureList'
import { ArmedToolSettings } from '../ToolProperties'
import { PanelHeader } from '../../ui'
import { DocumentMultiple20Regular } from '@fluentui/react-icons'

const useStyles = makeStyles({
  right: {
    position: 'relative',
    width: `${layout.rightPanelWidth}px`,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    backgroundColor: surfaces.panel,
    borderLeft: `1px solid ${surfaces.stroke}`
  }
})

/** What the Edit panel is called for each of Edit's tools. */
const EDIT_TITLES: Record<string, string> = { 'edit-text': 'Select text and objects', 'edit-add-text': 'Add text' }

/** What the Fill and sign panel is called for each tool, as the toolbar names them. */
const SIGN_TITLES: Record<string, string> = {
  'fs-text': 'Type text',
  'fs-check': 'Check mark',
  'fs-cross': 'Cross mark',
  'fs-dot': 'Dot',
  'fs-rect': 'Rectangle',
  'fs-line': 'Line',
  'fs-date': 'Date',
  'fs-signature': 'Sign',
  'fs-initials': 'Initials'
}

const asPanel = (id: string, title: string, patch?: Partial<ToolDefinition>): ToolDefinition => ({ ...(toolById(id) as ToolDefinition), title, ...patch })

/** The left side of a document: whichever tool panel the toolbar opened. */
export function LeftPanelHost({ tabId }: { tabId: string }): React.JSX.Element | null {
  const panel = useWorkspace((s) => s.views[tabId]?.leftPanel)
  const armed = useWorkspace((s) => s.views[tabId]?.tool ?? 'select')
  const openForm = useWorkspace((s) => s.views[tabId]?.openForm)
  const patchView = useWorkspace((s) => s.patchView)
  if (!panel) return null
  // Closing a panel forgets the form it had open, so the next time it opens on the tool's usual one. (Closing the panel of a mode
  // that has no Done button also ends the mode: the workspace store does that.)
  const close = (): void => patchView(tabId, { leftPanel: null, openForm: null })

  if (panel === 'edit') {
    // Closing the Edit panel ends editing: what is being typed is written first.
    const closeEdit = (): void => {
      void commitText().then((done) => {
        if (!done) return
        if (useWorkspace.getState().views[tabId]?.mode === 'edit') patchView(tabId, { mode: 'view', tool: 'select' })
        close()
      })
    }
    return <ToolPanel key="edit" tool={asPanel('edit', EDIT_TITLES[armed] ?? 'Edit')} onClose={closeEdit} />
  }
  if (panel === 'convert') return <ToolPanel key="convert" tool={asPanel('export', openForm && EXPORT_NAMES[openForm] ? `Convert to ${EXPORT_NAMES[openForm]}` : 'Convert', { panel: [] })} onClose={close} intro={<ExportForm tabId={tabId} />} />
  if (panel === 'esign') {
    return (
      <ToolPanel
        key="esign"
        tool={asPanel('fill-sign', SIGN_TITLES[armed] ?? (armed === 'select' ? (openForm === 'fs-initials' ? 'Initials' : 'Sign') : 'Fill and sign'), { panel: [] })}
        onClose={close}
        intro={
          <>
            <ArmedToolSettings tabId={tabId} />
            {(armed === 'fs-signature' || armed === 'fs-initials' || armed === 'select') && <SignatureList tabId={tabId} hasDocument />}
          </>
        }
      />
    )
  }
  const tool = toolById(panel)
  if (!tool) return null
  return <ToolPanel key={tool.id} tool={tool} onClose={close} />
}

const TITLES = { comments: 'Comments', bookmarks: 'Bookmarks', pages: 'Pages', fields: 'Fields', search: 'Search results', signatures: 'Signatures' } as const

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
        <PanelHeader
          title="Pages"
          icon={<DocumentMultiple20Regular />}
          onClose={close}
          actions={
            <>
            <Tooltip content="Insert blank page after this one" relationship="label">
              <Button
                appearance="subtle"
                size="small"
                icon={<DocumentAdd20Regular />}
                aria-label="Insert blank page after this one"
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
                  <MenuItem onClick={() => runCommand('pages.insertFromFile')}>Insert pages from file…</MenuItem>
                  <MenuItem onClick={() => runCommand('pages.extract')}>Extract pages…</MenuItem>
                  <MenuItem onClick={() => runCommand('pages.split')}>Split document…</MenuItem>
                </MenuList>
              </MenuPopover>
            </Menu>
            </>
          }
        />
      )}
      {panel === 'pages' && <ThumbnailPanel tabId={tabId} embedded />}
      {panel === 'comments' && <CommentsPanel tabId={tabId} embedded onClose={close} />}
      {panel === 'bookmarks' && <OutlinePanel tabId={tabId} embedded onClose={close} />}
      {panel === 'fields' && <FieldsPanel tabId={tabId} onClose={close} />}
    </aside>
  )
}
