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
import { Dismiss16Regular, DocumentAdd20Regular, ScanCamera20Regular, Settings20Regular } from '@fluentui/react-icons'
import type { Converters } from '@shared/ipc'
import { customProblem, defaultPageSize, resolveFixedPageSize, resolvePageSize, type PageSizeChoice } from '@shared/pageSizes'
import { addImageFiles, addImageSourceFiles, clearStaged, createPdfFromStaged, removeStaged, scanPage, useStagedPages } from '../../store/scan'
import {
  addSourceFiles,
  beginCreateSession,
  chooseFiles,
  clearSessionFiles,
  closeCreateDialog,
  createBlankPdf,
  createFromClipboard,
  createPdfs,
  removeFile,
  setSingleSourceFile,
  useCreateDialog,
  useCreateSession
} from '../../store/convert'
import { takeIntent } from '../../store/wizards'
import { useWorkspace } from '../../store/workspace'
import { surfaces } from '../../theme/surfaces'
import { PageSizeField } from '../../ui/PageSizeField'
import { Centered, FileTile, Muted, OptionColumns, WizardHeading, WizardPage } from './WizardKit'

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
  thumbs: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS, justifyContent: 'center' },
  thumb: { position: 'relative', width: '84px', display: 'flex', flexDirection: 'column', alignItems: 'center' },
  thumbImage: { width: '84px', maxHeight: '110px', objectFit: 'contain', backgroundColor: '#fff', boxShadow: tokens.shadow4 },
  thumbRemove: { position: 'absolute', top: 0, right: 0, minWidth: 0 },
  full: { width: '100%' }
})

type Page = 'single' | 'multiple' | 'scanner' | 'clipboard' | 'blank'

const PAGES: { id: Page; label: string }[] = [
  { id: 'single', label: 'Single file' },
  { id: 'multiple', label: 'Multiple files' },
  { id: 'scanner', label: 'Scanner' },
  { id: 'clipboard', label: 'Clipboard' },
  { id: 'blank', label: 'Blank page' }
]

const PROGRAM: Record<string, { label: string; key: keyof Converters } | undefined> = {
  word: { label: 'Microsoft Word', key: 'word' },
  excel: { label: 'Microsoft Excel', key: 'excel' },
  powerpoint: { label: 'Microsoft PowerPoint', key: 'powerpoint' }
}

const plural = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`

/** Create a PDF (and Convert to PDF): the choice of where the content comes from, then one button. */
export function CreatePdfWizard({ tabId, title }: { tabId: string; title: string }): React.JSX.Element {
  const styles = useStyles()
  const { files, running, done, current, errors } = useCreateSession(tabId)
  const staged = useStagedPages(tabId)
  const [page, setPage] = useState<Page>('single')
  const [pageSize, setPageSize] = useState<PageSizeChoice>(defaultPageSize())
  const [scanSize, setScanSize] = useState<PageSizeChoice>(defaultPageSize())
  const [blankSize, setBlankSize] = useState<PageSizeChoice>(defaultPageSize())
  const [combine, setCombine] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const [busy, setBusy] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [blankError, setBlankError] = useState<string | null>(null)
  const [converters, setConverters] = useState<Converters | null>(null)

  // A conversion only runs while this page owns the session; each wizard tab keeps its own draft and cleans it up on unmount.
  useEffect(() => {
    beginCreateSession(tabId)
    void window.api.converters().then(setConverters)
    const intent = takeIntent(tabId)
    if (intent.page && PAGES.some((entry) => entry.id === intent.page)) setPage(intent.page as Page)
    return () => {
      closeCreateDialog(tabId)
      clearStaged(tabId)
    }
  }, [tabId])

  const choose = (next: Page): void => {
    setPage(next)
    clearSessionFiles(tabId)
    setScanError(null)
    setBlankError(null)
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
    if (running || busy) return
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

    if (page === 'scanner') {
      const images = accepted.filter((file) => file.kind === 'image')
      if (images.length > 0) {
        setScanError(null)
        await addImageSourceFiles(images, tabId)
      }
      if (images.length < accepted.length) {
        useWorkspace.getState().notify('warning', 'Only image files can be added to a scan.')
      }
      return
    }

    if (page === 'single' && accepted.length === 1) {
      setSingleSourceFile(tabId, accepted[0])
      return
    }

    if (page !== 'multiple') setPage('multiple')
    addSourceFiles(tabId, accepted)
  }

  const create = async (): Promise<void> => {
    await createPdfs(tabId, { pageSize: resolveFixedPageSize(pageSize), combine: page === 'multiple' && combine })
    const session = useCreateDialog.getState().sessions[tabId]
    if ((session?.made ?? 0) > 0 && session.errors.length === 0) finish()
  }

  const createScanned = async (): Promise<void> => {
    const size = resolvePageSize(scanSize)
    if (!size) return
    setBusy(true)
    const opened = await createPdfFromStaged({ pageSize: size }, tabId)
    setBusy(false)
    if (opened) finish()
  }

  const fromScanner = async (): Promise<void> => {
    setScanError(null)
    setBusy(true)
    const problem = await scanPage(tabId)
    setBusy(false)
    if (problem) setScanError(problem)
  }

  const createBlank = async (): Promise<void> => {
    if (busy) return
    setBlankError(null)
    setBusy(true)
    try {
      await createBlankPdf(resolveFixedPageSize(blankSize))
      finish()
    } catch (err) {
      setBlankError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const canCreate = page === 'single' || page === 'multiple' ? files.length > 0 && !running && missing.length === 0 && !customProblem(pageSize) : false

  return (
    <WizardPage
      tabId={tabId}
      title={title === 'Convert to PDF' ? 'Convert to PDF' : 'Create a PDF'}
      onDropFiles={(dropped) => void handleDropFiles(dropped)}
    >
      <WizardHeading>Create a PDF from almost any file</WizardHeading>
      <OptionColumns options={PAGES} value={page} onChange={choose}>
        {(page === 'single' || page === 'multiple') && (
          <>
            {page === 'single' ? (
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
                  <Muted>No files yet. Add the files you want to turn into PDFs.</Muted>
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
            <Button appearance="primary" size="large" disabled={!canCreate} icon={running ? <Spinner size="tiny" /> : undefined} onClick={() => void create()}>
              Create
            </Button>
          </>
        )}

        {page === 'scanner' && (
          <>
            <Muted>Scanning uses the Windows scan dialog, where you choose the scanner, color and resolution. Add as many pages as you need.</Muted>
            <div style={{ display: 'flex', gap: tokens.spacingHorizontalS }}>
              <Button icon={busy ? <Spinner size="tiny" /> : <ScanCamera20Regular />} disabled={busy} onClick={() => void fromScanner()}>
                Scan a page…
              </Button>
              <Button icon={<DocumentAdd20Regular />} disabled={busy} onClick={() => void addImageFiles(tabId)}>
                Add image files…
              </Button>
            </div>
            {scanError && (
              <MessageBar intent="error">
                <MessageBarBody>{scanError}</MessageBarBody>
              </MessageBar>
            )}
            {staged.length > 0 && (
              <>
                <div className={styles.thumbs}>
                  {staged.map((item, index) => (
                    <div key={item.id} className={styles.thumb} title={item.name}>
                      <img className={styles.thumbImage} src={item.preview} alt={`Page ${index + 1}`} />
                      <Text size={200}>{index + 1}</Text>
                      <Button className={styles.thumbRemove} size="small" appearance="subtle" disabled={busy} icon={<Dismiss16Regular />} aria-label={`Remove page ${index + 1}`} onClick={() => removeStaged(item.id, tabId)} />
                    </div>
                  ))}
                </div>
                <PageSizeField label="Paper size" value={scanSize} onChange={setScanSize} disabled={busy} imageOption="Match each image" hideOrientation hint="Pages turn to fit each picture." />
              </>
            )}
            <Button appearance="primary" size="large" disabled={staged.length === 0 || busy || !!customProblem(scanSize)} icon={busy ? <Spinner size="tiny" /> : undefined} onClick={() => void createScanned()}>
              Create
            </Button>
          </>
        )}

        {page === 'clipboard' && (
          <>
            <Muted>Creates a PDF from the image or text on your clipboard.</Muted>
            <PageSizeField label="Paper size" value={pageSize} onChange={setPageSize} disabled={busy} />
            <Centered>
              <Button
                appearance="primary"
                size="large"
                disabled={busy || !!customProblem(pageSize)}
                icon={busy ? <Spinner size="tiny" /> : undefined}
                onClick={async () => {
                  setBusy(true)
                  const ok = await createFromClipboard(resolveFixedPageSize(pageSize))
                  setBusy(false)
                  if (ok) finish()
                }}
              >
                Create from clipboard
              </Button>
            </Centered>
          </>
        )}

        {page === 'blank' && (
          <>
            <FileTile label="Blank page" />
            <PageSizeField label="Page size" value={blankSize} onChange={setBlankSize} disabled={busy} />
            {blankError && (
              <MessageBar intent="error">
                <MessageBarBody>{blankError}</MessageBarBody>
              </MessageBar>
            )}
            <Button
              appearance="primary"
              size="large"
              disabled={busy || !!customProblem(blankSize)}
              icon={busy ? <Spinner size="tiny" /> : undefined}
              onClick={() => void createBlank()}
            >
              Create
            </Button>
          </>
        )}
        {page === 'multiple' && files.length > 0 && <Muted>{plural(files.length, 'file')} ready.</Muted>}
      </OptionColumns>
    </WizardPage>
  )
}
