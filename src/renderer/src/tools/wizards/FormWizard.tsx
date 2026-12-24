import { useState } from 'react'
import { Button, Checkbox, MessageBar, MessageBarBody, Spinner, Text } from '@fluentui/react-components'
import type { OpenedFile } from '@shared/ipc'
import { enterMode, openFiles } from '../../store/actions'
import { createBlankPdf } from '../../store/convert'
import { readPaths } from '../TaskKit'
import { useWorkspace } from '../../store/workspace'
import { FileTile, Muted, OptionColumns, WizardHeading, WizardPage } from './WizardKit'

type Source = 'file' | 'blank'

/** Prepare a form: pick the document to turn into a form, then start placing fields on it. */
export function FormWizard({ tabId }: { tabId: string }): React.JSX.Element {
  const [source, setSource] = useState<Source>('file')
  const [file, setFile] = useState<OpenedFile | null>(null)
  const [signatures, setSignatures] = useState(false)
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
      setSource('file')
      setFile(files[0])
    }
  }

  const create = async (): Promise<void> => {
    if (working) return
    setError(null)
    setWorking(true)
    try {
      if (source === 'file' && file) await openFiles([file])
      else if (source === 'blank') await createBlankPdf()
      const state = useWorkspace.getState()
      const opened = state.activeTabId
      if (opened === tabId || !state.documents[opened]) return
      // Fields are placed from the form tools; a document that needs signatures starts with the signature field armed.
      enterMode(opened, 'form', signatures ? 'form-signature' : 'select')
      state.closeTab(tabId)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setWorking(false)
    }
  }

  return (
    <WizardPage tabId={tabId} title="Prepare a form" onDropPaths={(paths) => void dropFile(paths)}>
      <WizardHeading>Choose how to start your form</WizardHeading>
      <OptionColumns<Source>
        options={[
          { id: 'file' as Source, label: 'Choose a file' },
          { id: 'blank' as Source, label: 'Start from a blank page' }
        ]}
        value={source}
        onChange={(next) => {
          setError(null)
          setSource(next)
        }}
      >
        {source === 'file' ? (
          <>
            <FileTile disabled={working} onClick={() => void choose()} onDropPaths={(paths) => void dropFile(paths)} label="Choose a file" />
            {file ? <Text weight="semibold">{file.name}</Text> : null}
            <Button appearance="outline" disabled={working} onClick={() => void choose()}>
              {file ? 'Choose another file' : 'Choose a file'}
            </Button>
          </>
        ) : (
          <>
            <FileTile label="Blank page" />
            <Muted>A new blank page to add form fields to.</Muted>
          </>
        )}
        <Checkbox checked={signatures} disabled={working} label="This form needs signatures" onChange={(_event, data) => setSignatures(data.checked === true)} />
        {error && (
          <MessageBar intent="error">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}
        <Button appearance="primary" size="large" disabled={working || (source === 'file' && !file)} icon={working ? <Spinner size="tiny" /> : undefined} onClick={() => void create()}>
          Create form
        </Button>
        {source === 'file' && <Muted>Existing form fields in your file are kept. Next, add new fields with the form tools.</Muted>}
      </OptionColumns>
    </WizardPage>
  )
}
