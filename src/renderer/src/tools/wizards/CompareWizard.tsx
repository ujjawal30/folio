import { useEffect, useRef, useState } from 'react'
import { Button, makeStyles, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Spinner, Text, tokens, Tooltip } from '@fluentui/react-components'
import { ArrowSwap20Regular, Dismiss16Regular, MoreHorizontal20Regular } from '@fluentui/react-icons'
import { getEngine } from '../../engine/pdfiumEngine'
import { openFiles } from '../../store/actions'
import { openBytes } from '../../store/documents'
import { ProgressRow, readPaths } from '../TaskKit'
import { compareWith, openCompareDialog } from '../../store/compare'
import { takeIntent } from '../../store/wizards'
import { useWorkspace } from '../../store/workspace'
import { Card } from '../../ui/index'
import { FileTile, Muted, WizardHeading, WizardPage } from './WizardKit'

interface Chosen {
  path: string
  name: string
  data: ArrayBuffer
  password: string
  /** Set when it came from an open tab, so that tab is used as it is. */
  tabId?: string
}

const useStyles = makeStyles({
  card: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXL, marginBottom: tokens.spacingVerticalXXXL },
  row: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: tokens.spacingHorizontalXXL },
  side: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalM, width: '240px' },
  fileName: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  buttons: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  swap: { alignSelf: 'center' },
  after: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalM, paddingTop: tokens.spacingVerticalS }
})

/** Compare files: pick the old and the new file, then see what changed in the words. */
export function CompareWizard({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const documents = useWorkspace((s) => s.documents)
  const [oldFile, setOldFile] = useState<Chosen | null>(null)
  const [newFile, setNewFile] = useState<Chosen | null>(null)
  const [working, setWorking] = useState(false)
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    const intent = takeIntent(tabId)
    if (intent.compareSeed) setOldFile(intent.compareSeed)
  }, [tabId])

  const fromDisk = async (set: (file: Chosen) => void): Promise<void> => {
    const files = await window.api.openFileDialog()
    if (files[0]) set({ path: files[0].path, name: files[0].name, data: files[0].data.slice().buffer, password: '' })
  }

  // Dropping onto a specific tile replaces that side; dropping onto the page fills Old then New.
  const dropFiles = async (slot: 'old' | 'new' | 'auto', paths: string[]): Promise<void> => {
    if (working) return
    const loaded = (await readPaths(paths)).map((file): Chosen => ({
      path: file.path,
      name: file.name,
      data: file.data.slice().buffer,
      password: ''
    }))
    if (loaded.length === 0) return
    if (slot === 'old') {
      setOldFile(loaded[0])
      if (loaded[1] && !newFile) setNewFile(loaded[1])
      return
    }
    if (slot === 'new') {
      setNewFile(loaded[0])
      return
    }
    let old = oldFile
    let next = newFile
    let skipped = false
    for (const chosen of loaded) {
      if (!old) {
        old = chosen
        setOldFile(chosen)
      } else if (!next) {
        next = chosen
        setNewFile(chosen)
      } else {
        skipped = true
        break
      }
    }
    if (skipped) {
      useWorkspace.getState().notify('info', 'Both files are already chosen. Drop onto Old file or New file to replace one.')
    }
  }

  const fromOpen = async (tab: string, set: (file: Chosen) => void): Promise<void> => {
    const info = useWorkspace.getState().documents[tab]
    if (info) set({ path: info.path, name: info.name, data: await getEngine().save(info.engineId), password: info.password, tabId: tab })
  }

  const compare = async (): Promise<void> => {
    if (!oldFile || !newFile || working) return
    setWorking(true)
    try {
      // The newer file is the document the differences are shown on.
      let target = newFile.tabId && useWorkspace.getState().documents[newFile.tabId] ? newFile.tabId : undefined
      if (!target) {
        if (newFile.path === '') {
          target = await openBytes(newFile.name, newFile.data)
        } else {
          await openFiles([{ path: newFile.path, name: newFile.name, data: new Uint8Array(newFile.data) }])
          const state = useWorkspace.getState()
          if (state.activeTabId === tabId || !state.documents[state.activeTabId]) return
          target = state.activeTabId
        }
      }
      useWorkspace.getState().setActiveTab(target)
      openCompareDialog(target)
      await compareWith(oldFile.name, oldFile.data, oldFile.password)
      useWorkspace.getState().closeTab(tabId)
    } finally {
      setWorking(false)
    }
  }

  const side = (slot: 'old' | 'new', label: string, file: Chosen | null, set: (file: Chosen | null) => void): React.JSX.Element => (
    <div className={styles.side}>
      <Text>{label}</Text>
      <FileTile
        disabled={working}
        onClick={() => void fromDisk(set)}
        onDropPaths={(paths) => void dropFiles(slot, paths)}
        label={`Choose the ${label.toLowerCase()}`}
      />
      <span className={styles.fileName} title={file?.name}>
        <Muted>{file ? file.name : 'No file chosen'}</Muted>
      </span>
      <div className={styles.buttons}>
        <Button size="small" appearance="outline" disabled={working} onClick={() => void fromDisk(set)}>
          Choose a file
        </Button>
        {file && (
          <Tooltip content={`Clear ${label.toLowerCase()}`} relationship="label">
            <Button size="small" appearance="subtle" disabled={working} icon={<Dismiss16Regular />} aria-label={`Clear ${label.toLowerCase()}`} onClick={() => set(null)} />
          </Tooltip>
        )}
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Tooltip content={`More ways to choose the ${label.toLowerCase()}`} relationship="label">
              <Button size="small" appearance="outline" disabled={working} icon={<MoreHorizontal20Regular />} aria-label={`More ways to choose the ${label.toLowerCase()}`} />
            </Tooltip>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {Object.entries(documents).length === 0 && <MenuItem disabled>No open files</MenuItem>}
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
    <WizardPage tabId={tabId} title="Compare files" onDropPaths={(paths) => void dropFiles('auto', paths)}>
      <WizardHeading>Choose the files to compare</WizardHeading>
      <Card hero padded className={styles.card}>
        <div className={styles.row}>
          {side('old', 'Old file', oldFile, setOldFile)}
          <Tooltip content="Swap the files" relationship="label">
            <Button
              className={styles.swap}
              appearance="subtle"
              icon={<ArrowSwap20Regular />}
              aria-label="Swap the files"
              disabled={working || (!oldFile && !newFile)}
              onClick={() => {
                setOldFile(newFile)
                setNewFile(oldFile)
              }}
            />
          </Tooltip>
          {side('new', 'New file', newFile, setNewFile)}
        </div>
        <div className={styles.after}>
          {working && <ProgressRow label="Comparing text…" />}
          <Muted>Folio compares the text of both files in reading order. Images and layout aren’t compared.</Muted>
          <Button appearance="primary" size="large" disabled={!oldFile || !newFile || working} icon={working ? <Spinner size="tiny" /> : undefined} onClick={() => void compare()}>
            Compare
          </Button>
        </div>
      </Card>
    </WizardPage>
  )
}
