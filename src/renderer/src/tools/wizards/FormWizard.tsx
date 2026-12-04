import { useState } from 'react'
import { Button, Checkbox, Text } from '@fluentui/react-components'
import type { OpenedFile } from '@shared/ipc'
import { enterMode, openFiles } from '../../store/actions'
import { createBlankPdf } from '../../store/convert'
import { readPaths } from '../TaskKit'
import { useWorkspace } from '../../store/workspace'
import { Centered, FileTile, Muted, OptionColumns, WizardHeading, WizardPage } from './WizardKit'

type Source = 'file' | 'blank'

/** Prepare a form: pick the document to turn into a form, then start placing fields on it. */
export function FormWizard({ tabId }: { tabId: string }): React.JSX.Element {
  const [source, setSource] = useState<Source>('file')
  const [file, setFile] = useState<OpenedFile | null>(null)
  const [signatures, setSignatures] = useState(false)

  const choose = async (): Promise<void> => {
    const files = await window.api.openFileDialog()
    if (files[0]) setFile(files[0])
  }

  const dropFile = async (paths: string[]): Promise<void> => {
    const files = await readPaths(paths)
    if (files[0]) {
      setSource('file')
      setFile(files[0])
    }
  }

  const create = async (): Promise<void> => {
    const before = Object.keys(useWorkspace.getState().documents)
    if (source === 'file' && file) await openFiles([file])
    else if (source === 'blank') await createBlankPdf()
    const state = useWorkspace.getState()
    const opened = state.activeTabId
    if (before.includes(opened) || !state.documents[opened]) return
    // Fields are placed from the form tools; a document that needs signatures starts with the signature field armed.
    enterMode(opened, 'form', signatures ? 'form-signature' : 'select')
    state.closeTab(tabId)
  }

  return (
    <WizardPage tabId={tabId} title="Prepare a form" onDropPaths={(paths) => void dropFile(paths)}>
      <WizardHeading>Choose an option to create a form</WizardHeading>
      <OptionColumns<Source>
        options={[
          { id: 'file' as Source, label: 'Select a file' },
          { id: 'blank' as Source, label: 'Start from blank page' }
        ]}
        value={source}
        onChange={setSource}
      >
        {source === 'file' ? (
          <>
            <FileTile onClick={() => void choose()} label="Select a file" />
            <Button appearance="transparent" onClick={() => void choose()}>
              {file ? file.name : 'Select a file'}
            </Button>
          </>
        ) : (
          <>
            <FileTile label="Blank page" />
            <Muted>A new one-page document to put fields on.</Muted>
          </>
        )}
        <Checkbox checked={signatures} label="This document requires signatures" onChange={(_event, data) => setSignatures(data.checked === true)} />
        <Centered>
          <Button appearance="primary" size="large" disabled={source === 'file' && !file} onClick={() => void create()}>
            Create form
          </Button>
          {source === 'file' && <Text size={200}>Existing form fields in the file are kept. Fields are added with the form tools.</Text>}
        </Centered>
      </OptionColumns>
    </WizardPage>
  )
}
