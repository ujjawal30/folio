import { toolById } from '@shared/tools'
import { useWorkspace } from '../store/workspace'
import { CombineWizard } from './wizards/CombineWizard'
import { CompareWizard } from './wizards/CompareWizard'
import { ConvertPdfWizard } from './wizards/ConvertPdfWizard'
import { CreatePdfWizard } from './wizards/CreatePdfWizard'
import { FormWizard } from './wizards/FormWizard'
import { ScanWizard } from './wizards/ScanWizard'
import { TaskLanding } from './TaskLanding'

/** A tool opened with no file: a wizard for the tools that make files, otherwise one landing page (a drop target, recent files, what the tool offers). */
export function ToolPageHost({ tabId }: { tabId: string }): React.JSX.Element | null {
  const toolId = useWorkspace((s) => s.tabs.find((tab) => tab.id === tabId)?.toolId)
  const tool = toolId ? toolById(toolId) : undefined
  if (!tool) return null

  if (tool.landing === 'wizard') {
    if (tool.id === 'combine') return <CombineWizard tabId={tabId} />
    if (tool.id === 'compare') return <CompareWizard tabId={tabId} />
    if (tool.id === 'convert-to-pdf') return <ConvertPdfWizard tabId={tabId} />
    if (tool.id === 'scan-ocr') return <ScanWizard tabId={tabId} />
    if (tool.id === 'prepare-form') return <FormWizard tabId={tabId} />
    return <CreatePdfWizard tabId={tabId} />
  }
  return <TaskLanding tabId={tabId} tool={tool} />
}
