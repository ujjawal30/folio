import { useState } from 'react'
import { Button, makeStyles, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Text, tokens, Tooltip } from '@fluentui/react-components'
import { ArrowSwap20Regular, MoreHorizontal20Regular } from '@fluentui/react-icons'
import { getEngine } from '../../engine/pdfiumEngine'
import { openFiles } from '../../store/actions'
import { ProgressRow, readPaths } from '../TaskKit'
import { compareWith, openCompareDialog } from '../../store/compare'
import { useWorkspace } from '../../store/workspace'
import { FileTile, Muted, WizardHeading, WizardPage } from './WizardKit'

interface Chosen {
  name: string
  data: ArrayBuffer
  password: string
  /** Set when it came from an open tab, so that tab is used as it is. */
  tabId?: string
}

const useStyles = makeStyles({
  row: { display: 'flex', justifyContent: 'center', alignItems: 'flex-start', gap: tokens.spacingHorizontalXXL },
  side: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalM, width: '200px' },
  buttons: { display: 'flex', gap: tokens.spacingHorizontalXS },
  swap: { alignSelf: 'center', marginTop: '70px' },
  after: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalL, padding: `${tokens.spacingVerticalXXL} 0 ${tokens.spacingVerticalXXXL}` }
})

/** Compare files: pick the old and the new file, then see what changed in the words. */
export function CompareWizard({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const documents = useWorkspace((s) => s.documents)
  const [oldFile, setOldFile] = useState<Chosen | null>(null)
  const [newFile, setNewFile] = useState<Chosen | null>(null)
  const [working, setWorking] = useState(false)

  const fromDisk = async (set: (file: Chosen) => void): Promise<void> => {
    const files = await window.api.openFileDialog()
    if (files[0]) set({ name: files[0].name, data: files[0].data.slice().buffer, password: '' })
  }

  // Dropped files fill the old file first, then the new one.
  const dropFiles = async (paths: string[]): Promise<void> => {
    let old = oldFile
    let next = newFile
    for (const file of await readPaths(paths)) {
      const chosen: Chosen = { name: file.name, data: file.data.slice().buffer, password: '' }
      if (!old) {
        old = chosen
        setOldFile(chosen)
      } else if (!next) {
        next = chosen
        setNewFile(chosen)
      } else break
    }
  }

  const fromOpen = async (tab: string, set: (file: Chosen) => void): Promise<void> => {
    const info = useWorkspace.getState().documents[tab]
    if (info) set({ name: info.name, data: await getEngine().save(info.engineId), password: info.password, tabId: tab })
  }

  const compare = async (): Promise<void> => {
    if (!oldFile || !newFile) return
    setWorking(true)
    try {
      // The newer file is the document the differences are shown on.
      let target = newFile.tabId
      if (!target) {
        const before = Object.keys(useWorkspace.getState().documents)
        await openFiles([{ path: '', name: newFile.name, data: new Uint8Array(newFile.data) }])
        const state = useWorkspace.getState()
        if (before.includes(state.activeTabId) || !state.documents[state.activeTabId]) return
        target = state.activeTabId
      }
      useWorkspace.getState().setActiveTab(target)
      openCompareDialog(target)
      await compareWith(oldFile.name, oldFile.data, oldFile.password)
      useWorkspace.getState().closeTab(tabId)
    } finally {
      setWorking(false)
    }
  }

  const side = (label: string, file: Chosen | null, set: (file: Chosen | null) => void): React.JSX.Element => (
    <div className={styles.side}>
      <Text>{label}</Text>
      <FileTile onClick={() => void fromDisk(set)} label={`Select the ${label.toLowerCase()}`} />
      <Muted>{file ? file.name : 'No file chosen'}</Muted>
      <div className={styles.buttons}>
        <Button size="small" appearance="outline" onClick={() => void fromDisk(set)}>
          Select File
        </Button>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button size="small" appearance="outline" icon={<MoreHorizontal20Regular />} aria-label={`More ways to choose the ${label.toLowerCase()}`} />
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {Object.entries(documents).length === 0 && <MenuItem disabled>No files are open</MenuItem>}
              {Object.entries(documents).map(([id, info]) => (
                <MenuItem key={id} onClick={() => void fromOpen(id, set)}>
                  {info.name}
                </MenuItem>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
    </div>
  )

  return (
    <WizardPage tabId={tabId} title="Compare files" onDropPaths={(paths) => void dropFiles(paths)}>
      <WizardHeading>Select Files to Compare</WizardHeading>
      <div className={styles.row}>
        {side('Old File', oldFile, setOldFile)}
        <Tooltip content="Swap the files" relationship="label">
          <Button
            className={styles.swap}
            appearance="subtle"
            icon={<ArrowSwap20Regular />}
            aria-label="Swap the files"
            disabled={!oldFile && !newFile}
            onClick={() => {
              setOldFile(newFile)
              setNewFile(oldFile)
            }}
          />
        </Tooltip>
        {side('New File', newFile, setNewFile)}
      </div>
      <div className={styles.after}>
        {working && <ProgressRow label="Comparing the words…" />}
        <Muted>The words of the two files are compared in reading order. Pictures and layout are not compared.</Muted>
        <Button appearance="primary" size="large" disabled={!oldFile || !newFile || working} onClick={() => void compare()}>
          Compare
        </Button>
      </div>
    </WizardPage>
  )
}
