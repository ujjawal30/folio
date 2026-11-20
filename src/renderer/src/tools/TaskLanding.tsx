import { makeStyles, Text, tokens } from '@fluentui/react-components'
import { Settings20Regular } from '@fluentui/react-icons'
import type { ToolDefinition } from '@shared/tools'
import { CommandIcon } from '../commands/icons'
import { getCommand } from '../commands/registry'
import { chooseFileForToolPage, openFilesForToolPage } from '../store/actions'
import { Eyebrow } from '../ui/index'
import { entryIcon } from '../viewer/modeEntries'
import { WizardHeading, WizardPage } from './wizards/WizardKit'
import { DropTarget, RecentPicker } from './TaskKit'

const useStyles = makeStyles({
  column: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXL, maxWidth: '640px', margin: '0 auto', paddingBottom: tokens.spacingVerticalXXXL },
  offers: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  offer: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`, color: tokens.colorNeutralForeground3 },
  icon: { display: 'inline-grid', placeItems: 'center', width: '20px', height: '20px', '& svg': { width: '20px', height: '20px' } }
})

/**
 * A tool that works on a document, opened with no document: the landing page. A large target takes the file (drop
 * a PDF, browse, or pick a recent one) and the tool then opens on it, as it did from the old "Select a file" button; under
 * it, what the tool will offer, so the page is not empty.
 */
export function TaskLanding({ tabId, tool }: { tabId: string; tool: ToolDefinition }): React.JSX.Element {
  const styles = useStyles()
  const offers = (tool.panel ?? []).filter((section) => section.items.length > 0)
  return (
    <WizardPage tabId={tabId} title={tool.title} onDropPaths={(paths) => void openFilesForToolPage(tool.id, tabId, paths)}>
      <WizardHeading>{tool.headline ?? tool.description.replace(/\.?$/, '.')}</WizardHeading>
      <div className={styles.column}>
        <DropTarget description="Choose the document to work on. The tool opens on it." onPaths={(paths) => void openFilesForToolPage(tool.id, tabId, paths)} onBrowse={() => void chooseFileForToolPage(tool.id, tabId)} />
        <RecentPicker onPick={(file) => void openFilesForToolPage(tool.id, tabId, [file.path])} />
        {offers.length > 0 && (
          <div className={styles.offers} aria-label={`What ${tool.title} offers`}>
            <Eyebrow>What you can do here</Eyebrow>
            {offers.flatMap((section) =>
              section.items.map((item) => {
                const label = item.label ?? (item.command ? getCommand(item.command)?.label : undefined)
                if (!label) return null
                return (
                  <div key={item.command ?? item.form} className={styles.offer}>
                    <span className={styles.icon}>{item.command ? <CommandIcon command={item.command} /> : item.form ? entryIcon({ kind: 'form', form: item.form, label }) : <Settings20Regular />}</span>
                    <Text>{label.replace(/…$/, '')}</Text>
                  </div>
                )
              })
            )}
          </div>
        )}
      </div>
    </WizardPage>
  )
}
