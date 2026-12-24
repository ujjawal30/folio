import { useState } from 'react'
import { Button, makeStyles, mergeClasses, MessageBar, MessageBarBody, Spinner, Text, tokens } from '@fluentui/react-components'
import { DocumentText48Regular, ScanCamera48Regular } from '@fluentui/react-icons'
import type { OpenedFile } from '@shared/ipc'
import { openFiles } from '../../store/actions'
import { dropProps, readPaths } from '../TaskKit'
import { openCreateDialog } from '../../store/convert'
import { openRecognizeDialog } from '../../store/scan'
import { useWorkspace } from '../../store/workspace'
import { surfaces } from '../../theme/surfaces'
import { WizardHeading, WizardPage } from './WizardKit'

const useStyles = makeStyles({
  tiles: { display: 'flex', justifyContent: 'center', gap: tokens.spacingHorizontalXXXL },
  choice: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalM, width: '190px' },
  tile: {
    display: 'grid',
    placeItems: 'center',
    width: '168px',
    height: '218px',
    border: `1px solid ${surfaces.stroke}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground3,
    cursor: 'pointer',
    ':hover': { outline: `1px solid ${tokens.colorBrandStroke1}` }
  },
  tileOver: { outline: `2px dashed ${tokens.colorBrandStroke1}`, backgroundColor: surfaces.selected },
  chosen: { outline: `2px solid ${tokens.colorBrandStroke1}` },
  after: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalL, padding: `${tokens.spacingVerticalXXL} 0 ${tokens.spacingVerticalXXXL}` }
})

/** Scan & OCR: choose a file (or scan a document), then recognize its text. */
export function ScanWizard({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const [file, setFile] = useState<OpenedFile | null>(null)
  const [over, setOver] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const choose = async (): Promise<void> => {
    const files = await window.api.openFileDialog()
    if (files[0]) {
      setError(null)
      setFile(files[0])
    }
  }

  const dropFile = async (paths: string[]): Promise<void> => {
    if (working) return
    const files = await readPaths(paths)
    if (files[0]) {
      setError(null)
      setFile(files[0])
    }
  }

  const start = async (): Promise<void> => {
    if (!file || working) return
    setError(null)
    setWorking(true)
    try {
      await openFiles([file])
      const state = useWorkspace.getState()
      const opened = state.activeTabId
      if (opened !== tabId && state.documents[opened]) {
        openRecognizeDialog(opened)
        state.closeTab(tabId)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setWorking(false)
    }
  }

  return (
    <WizardPage tabId={tabId} title="Scan and recognize text" onDropPaths={(paths) => void dropFile(paths)}>
      <WizardHeading>Choose a file or scan a document to make its text searchable</WizardHeading>
      <div className={styles.tiles}>
        <div className={styles.choice}>
          <button
            type="button"
            disabled={working}
            className={mergeClasses(styles.tile, !!file && styles.chosen, over && !working && styles.tileOver)}
            aria-label="Choose a file"
            onClick={() => void choose()}
            {...dropProps((paths) => void dropFile(paths), setOver, working)}
          >
            <DocumentText48Regular />
          </button>
          <Text weight="semibold" align="center">
            {file ? file.name : 'Choose a file'}
          </Text>
        </div>
        <div className={styles.choice}>
          <button type="button" disabled={working} className={styles.tile} aria-label="Scan a document" onClick={() => openCreateDialog('scanner')}>
            <ScanCamera48Regular />
          </button>
          <Text weight="semibold">Scan a document</Text>
        </div>
      </div>
      <div className={styles.after}>
        {error && (
          <MessageBar intent="error">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}
        <Button appearance="primary" size="large" disabled={!file || working} icon={working ? <Spinner size="tiny" /> : undefined} onClick={() => void start()}>
          Recognize text
        </Button>
      </div>
    </WizardPage>
  )
}
