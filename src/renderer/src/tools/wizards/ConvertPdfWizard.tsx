import { useEffect, useState } from 'react'
import {
  Button,
  Checkbox,
  makeStyles,
  MessageBar,
  MessageBarBody,
  ProgressBar,
  Spinner,
  Text,
  tokens
} from '@fluentui/react-components'
import { Dismiss16Regular, DocumentAdd20Regular, Settings20Regular } from '@fluentui/react-icons'
import type { Converters } from '@shared/ipc'
import { customProblem, defaultPageSize, resolveFixedPageSize, type PageSizeChoice } from '@shared/pageSizes'
import {
  addSourceFiles,
  beginCreateSession,
  chooseFiles,
  clearSessionFiles,
  closeCreateDialog,
  createPdfs,
  removeFile,
  setSingleSourceFile,
  useCreateDialog,
  useCreateSession
} from '../../store/convert'
import { useWorkspace } from '../../store/workspace'
import { surfaces } from '../../theme/surfaces'
import { PageSizeField } from '../../ui/PageSizeField'
import { FileTile, Muted, OptionColumns, WizardHeading, WizardPage } from './WizardKit'

const useStyles = makeStyles({
  list: { display: 'flex', flexDirection: 'column', gap: '2px', width: '100%', maxHeight: '240px', overflowY: 'auto' },
  file: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `2px ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusMedium,
    ':hover': { backgroundColor: surfaces.hover }
  },
  name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  advanced: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, width: '100%', padding: tokens.spacingHorizontalM, borderRadius: tokens.borderRadiusLarge, border: `1px solid ${surfaces.stroke}` },
  full: { width: '100%' }
})

type Mode = 'single' | 'multiple'

const MODES: { id: Mode; label: string }[] = [
  { id: 'single', label: 'Single file' },
  { id: 'multiple', label: 'Multiple files' }
]

const PROGRAM: Record<string, { label: string; key: keyof Converters } | undefined> = {
  word: { label: 'Microsoft Word', key: 'word' },
  excel: { label: 'Microsoft Excel', key: 'excel' },
  powerpoint: { label: 'Microsoft PowerPoint', key: 'powerpoint' }
}

const plural = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`

/** Convert to PDF: turn an existing file (or batch of files) into PDFs. */
export function ConvertPdfWizard({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const { files, running, done, current, errors } = useCreateSession(tabId)
  const [mode, setMode] = useState<Mode>('single')
  const [pageSize, setPageSize] = useState<PageSizeChoice>(defaultPageSize())
  const [combine, setCombine] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const [converters, setConverters] = useState<Converters | null>(null)

  useEffect(() => {
    beginCreateSession(tabId)
    void window.api.converters().then(setConverters)
    return () => closeCreateDialog(tabId)
  }, [tabId])

  const choose = (next: Mode): void => {
    setMode(next)
    clearSessionFiles(tabId)
  }

  const finish = (): void => {
    useWorkspace.getState().closeTab(tabId)
  }

  const missing = [
    ...new Set(
      files
        .filter((file) => {
          const program = PROGRAM[file.kind]
          return converters && program && !converters[program.key] && !converters.libreoffice
        })
        .map((file) => PROGRAM[file.kind]!.label)
    )
  ]

  const pickSingle = async (): Promise<void> => {
    const chosen = await window.api.chooseSourceFiles()
    if (chosen.length > 0) setSingleSourceFile(tabId, chosen[0])
  }

  const handleDropFiles = async (dropped: File[]): Promise<void> => {
    if (running) return
    const paths = dropped.map((file) => window.api.pathForFile(file)).filter(Boolean)
    if (paths.length === 0) {
      const hasPdf = dropped.some((file) => file.name.toLowerCase().endsWith('.pdf'))
      useWorkspace
        .getState()
        .notify(
          'warning',
          hasPdf
            ? 'Those files are already PDFs. Choose images, Word, Excel, PowerPoint, text or web page files.'
            : 'Only supported files from your computer can be dropped here.'
        )
      return
    }
    const { files: accepted, pdfs, unsupported } = await window.api.dropSources(paths)
    if (pdfs.length > 0 || unsupported.length > 0) {
      if (accepted.length === 0) {
        useWorkspace
          .getState()
          .notify(
            'warning',
            pdfs.length > 0 && unsupported.length === 0
              ? 'Those files are already PDFs. Choose images, Word, Excel, PowerPoint, text or web page files.'
              : 'Those files aren’t supported. Try images, Word, Excel, PowerPoint, text or web page files.'
          )
      } else {
        useWorkspace.getState().notify('warning', 'Some dropped files weren’t added because they are PDFs or unsupported formats.')
      }
    }
    if (accepted.length === 0) return

    if (mode === 'single' && accepted.length === 1) {
      setSingleSourceFile(tabId, accepted[0])
      return
    }

    if (mode !== 'multiple') setMode('multiple')
    addSourceFiles(tabId, accepted)
  }

  const convert = async (): Promise<void> => {
    await createPdfs(tabId, { pageSize: resolveFixedPageSize(pageSize), combine: mode === 'multiple' && combine })
    const session = useCreateDialog.getState().sessions[tabId]
    if ((session?.made ?? 0) > 0 && session.errors.length === 0) finish()
  }

  const canConvert = files.length > 0 && !running && missing.length === 0 && !customProblem(pageSize)

  return (
    <WizardPage tabId={tabId} title="Convert to PDF" onDropFiles={(dropped) => void handleDropFiles(dropped)}>
      <WizardHeading>Convert files to PDF</WizardHeading>
      <OptionColumns options={MODES} value={mode} onChange={choose}>
        {mode === 'single' ? (
          <>
            <FileTile
              disabled={running}
              onClick={() => void pickSingle()}
              onDropFiles={(dropped) => void handleDropFiles(dropped)}
              label="Choose a file"
            />
            {files[0] ? <Text weight="semibold">{files[0].name}</Text> : null}
            <Button appearance="outline" onClick={() => void pickSingle()} disabled={running}>
              {files[0] ? 'Choose another file' : 'Choose a file'}
            </Button>
            <Muted>Works with Word, Excel and PowerPoint files, text, web pages and images.</Muted>
          </>
        ) : (
          <>
            <Button icon={<DocumentAdd20Regular />} disabled={running} onClick={() => void chooseFiles(tabId)}>
              Add files…
            </Button>
            {files.length === 0 ? (
              <Muted>No files yet. Add the files you want to convert to PDF.</Muted>
            ) : (
              <div className={styles.list}>
                {files.map((file) => (
                  <div key={file.path} className={styles.file} title={file.path}>
                    <span className={styles.name}>{file.name}</span>
                    <Button size="small" appearance="subtle" icon={<Dismiss16Regular />} aria-label={`Remove ${file.name}`} disabled={running} onClick={() => removeFile(tabId, file.path)} />
                  </div>
                ))}
              </div>
            )}
            {files.length > 1 && <Checkbox checked={combine} disabled={running} label="Combine all files into one PDF" onChange={(_event, data) => setCombine(data.checked === true)} />}
            {files.length > 0 && <Muted>{plural(files.length, 'file')} ready.</Muted>}
          </>
        )}
        <Button appearance="transparent" icon={<Settings20Regular />} onClick={() => setAdvanced(!advanced)} aria-expanded={advanced}>
          Advanced settings
        </Button>
        {advanced && (
          <div className={styles.advanced}>
            <PageSizeField label="Paper size" hint="Used for text files, web pages and images. Word, Excel and PowerPoint files keep their own page size." value={pageSize} onChange={setPageSize} disabled={running} />
          </div>
        )}
        {missing.length > 0 && (
          <MessageBar intent="warning">
            <MessageBarBody>
              {missing.join(' and ')} {missing.length === 1 ? 'is' : 'are'} not installed on this computer, and neither is LibreOffice, so Folio can’t convert those files.
            </MessageBarBody>
          </MessageBar>
        )}
        {running && (
          <div className={styles.full}>
            <ProgressBar value={files.length > 0 ? done / files.length : 0} />
            <Muted>Converting {current}…</Muted>
          </div>
        )}
        {errors.length > 0 && (
          <MessageBar intent="error">
            <MessageBarBody>
              {errors.map((error, index) => (
                <div key={`${index}:${error}`}>{error}</div>
              ))}
            </MessageBarBody>
          </MessageBar>
        )}
        <Button appearance="primary" size="large" disabled={!canConvert} icon={running ? <Spinner size="tiny" /> : undefined} onClick={() => void convert()}>
          Convert
        </Button>
      </OptionColumns>
    </WizardPage>
  )
}
