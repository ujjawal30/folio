import { Button, makeStyles, Text, tokens } from '@fluentui/react-components'
import { toolById, type ToolCategory } from '@shared/tools'
import { chooseFileForToolPage } from '../store/actions'
import { requestCloseTab } from '../store/edits'
import { useWorkspace, type LeftPanelId } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { CommandBar } from '../viewer/CommandBar'
import { ToolPanel } from '../viewer/panels/ToolPanel'
import { CombineWizard } from './wizards/CombineWizard'
import { CompareWizard } from './wizards/CompareWizard'
import { CreatePdfWizard } from './wizards/CreatePdfWizard'
import { FormWizard } from './wizards/FormWizard'
import { ScanWizard } from './wizards/ScanWizard'

/** The command bar tab that goes with a tool's group, and the tool each tab opens on a page with no file. */
const BAR_TAB: Partial<Record<ToolCategory, LeftPanelId>> = { edit: 'edit', convert: 'convert', esign: 'esign' }
const BAR_TOOL: Record<string, string> = { edit: 'edit', convert: 'export', esign: 'fill-sign' }

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: surfaces.canvas },
  row: { display: 'flex', flex: 1, minHeight: 0 },
  center: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingVerticalXL,
    padding: tokens.spacingHorizontalXXL,
    textAlign: 'center'
  }
})

/** A tool opened with no file: its panel (greyed until there is a document) beside a prompt to choose one. */
export function ToolPageHost({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const toolId = useWorkspace((s) => s.tabs.find((tab) => tab.id === tabId)?.toolId)
  const tool = toolId ? toolById(toolId) : undefined
  if (!tool) return null

  if (tool.landing === 'wizard') {
    if (tool.id === 'combine') return <CombineWizard tabId={tabId} />
    if (tool.id === 'compare') return <CompareWizard tabId={tabId} />
    if (tool.id === 'scan-ocr') return <ScanWizard tabId={tabId} />
    if (tool.id === 'prepare-form') return <FormWizard tabId={tabId} />
    return <CreatePdfWizard tabId={tabId} title={tool.title} />
  }

  const active = BAR_TAB[tool.category] ?? 'alltools'
  const open = (panel: LeftPanelId): void => {
    if (panel === 'alltools') return useWorkspace.getState().showHome('tools')
    const target = toolById(BAR_TOOL[panel])
    if (target && target.id !== tool.id) useWorkspace.getState().retargetToolPage(tabId, target.id, target.title)
  }

  return (
    <div className={styles.root}>
      {/* Like Acrobat, the command bar is there before a file is: its tabs switch tools, and the rest waits for a document. */}
      <CommandBar tabId={tabId} landing={{ active, open }} />
      <div className={styles.row}>
        {tool.panel && <ToolPanel tool={tool} onBack={() => useWorkspace.getState().showHome(`tools:${tool.category}`)} onClose={() => void requestCloseTab(tabId)} />}
        <div className={styles.center}>
          <Text size={500} weight="semibold">
            {tool.headline ?? tool.description.replace(/\.?$/, '.')}
          </Text>
          <Button appearance="primary" size="large" onClick={() => void chooseFileForToolPage(tool.id, tabId)}>
            Select a file
          </Button>
        </div>
      </div>
    </div>
  )
}
