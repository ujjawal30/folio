import { useState } from 'react'
import { Button, makeStyles, MessageBar, MessageBarBody, Spinner, tokens, Tooltip } from '@fluentui/react-components'
import { Dismiss16Regular, ScanCamera48Regular } from '@fluentui/react-icons'
import type { OpenedFile } from '@shared/ipc'
import { openFiles } from '../../store/actions'
import { openCreateDialog } from '../../store/convert'
import { openRecognizeDialog } from '../../store/scan'
import { useWorkspace } from '../../store/workspace'
import { Card } from '../../ui/index'
import { readPaths } from '../TaskKit'
import { FileTile, Muted, WizardHeading, WizardPage } from './WizardKit'

const useStyles = makeStyles({
  card: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXL, marginBottom: tokens.spacingVerticalXXXL },
  tiles: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: tokens.spacingHorizontalXXL },
  choice: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalM, width: '240px' },
  fileRow: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: tokens.spacingHorizontalXS, maxWidth: '100%' },
  fileName: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  after: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalM, paddingTop: tokens.spacingVerticalS }
})

/** Scan & OCR: choose a file (or scan a document), then recognize its text. */
export function ScanWizard({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const [file, setFile] = useState<OpenedFile | null>(null)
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
      <Card hero padded className={styles.card}>
        <div className={styles.tiles}>
          <div className={styles.choice}>
            <FileTile
              disabled={working}
              onClick={() => void choose()}
              onDropPaths={(paths) => void dropFile(paths)}
              label="Choose a file"
            />
            <div className={styles.fileRow}>
              <span className={styles.fileName} title={file?.name}>
                <Muted>{file ? file.name : 'No file chosen'}</Muted>
              </span>
              {file && (
                <Tooltip content="Clear chosen file" relationship="label">
                  <Button size="small" appearance="subtle" disabled={working} icon={<Dismiss16Regular />} aria-label="Clear chosen file" onClick={() => setFile(null)} />
                </Tooltip>
              )}
            </div>
          </div>
          <div className={styles.choice}>
            <FileTile
              disabled={working}
              icon={<ScanCamera48Regular />}
              onClick={() => openCreateDialog('scanner')}
              label="Scan a document"
              actionLabel="Scan a document"
            />
            <Muted>Use your Windows scanner</Muted>
          </div>
        </div>
        <div className={styles.after}>
          {error && (
            <MessageBar intent="error">
              <MessageBarBody>{error}</MessageBarBody>
            </MessageBar>
          )}
          <Muted>Folio adds recognized words as an invisible layer so you can search and copy text.</Muted>
          <Button appearance="primary" size="large" disabled={!file || working} icon={working ? <Spinner size="tiny" /> : undefined} onClick={() => void start()}>
            Recognize text
          </Button>
        </div>
      </Card>
    </WizardPage>
  )
}
