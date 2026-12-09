import { useState } from 'react'
import { Button, makeStyles, mergeClasses, Text, tokens } from '@fluentui/react-components'
import { DocumentText48Regular, ScanCamera48Regular } from '@fluentui/react-icons'
import type { OpenedFile } from '@shared/ipc'
import { openFiles } from '../../store/actions'
import { readPaths } from '../TaskKit'
import { openRecognizeDialog, openScanDialog } from '../../store/scan'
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
  chosen: { outline: `2px solid ${tokens.colorBrandStroke1}` },
  after: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalL, padding: `${tokens.spacingVerticalXXL} 0 ${tokens.spacingVerticalXXXL}` }
})

/** Scan & OCR: choose a file (or scan a document), then recognize its text. */
export function ScanWizard({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const [file, setFile] = useState<OpenedFile | null>(null)

  const choose = async (): Promise<void> => {
    const files = await window.api.openFileDialog()
    if (files[0]) setFile(files[0])
  }

  const dropFile = async (paths: string[]): Promise<void> => {
    const files = await readPaths(paths)
    if (files[0]) setFile(files[0])
  }

  const start = async (): Promise<void> => {
    if (!file) return
    const before = Object.keys(useWorkspace.getState().documents)
    await openFiles([file])
    const state = useWorkspace.getState()
    const opened = state.activeTabId
    if (!before.includes(opened) && state.documents[opened]) {
      openRecognizeDialog(opened)
      state.closeTab(tabId)
    }
  }

  return (
    <WizardPage tabId={tabId} title="Scan and recognize text" onDropPaths={(paths) => void dropFile(paths)}>
      <WizardHeading>Choose a file or scan a document to make its text searchable</WizardHeading>
      <div className={styles.tiles}>
        <div className={styles.choice}>
          <button type="button" className={mergeClasses(styles.tile, !!file && styles.chosen)} aria-label="Choose a file" onClick={() => void choose()}>
            <DocumentText48Regular />
          </button>
          <Text weight="semibold" align="center">
            {file ? file.name : 'Choose a file'}
          </Text>
        </div>
        <div className={styles.choice}>
          <button type="button" className={styles.tile} aria-label="Scan a document" onClick={openScanDialog}>
            <ScanCamera48Regular />
          </button>
          <Text weight="semibold">Scan a document</Text>
        </div>
      </div>
      <div className={styles.after}>
        <Button appearance="primary" size="large" disabled={!file} onClick={() => void start()}>
          Recognize text
        </Button>
      </div>
    </WizardPage>
  )
}
