import { useEffect, useRef, useState } from 'react'
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  ProgressBar,
  Radio,
  RadioGroup,
  Select,
  Spinner,
  Text,
  tokens
} from '@fluentui/react-components'
import { Dismiss16Regular, DocumentAdd20Regular, ScanCamera20Regular } from '@fluentui/react-icons'
import { recognizeTab, ocrLanguages, type OcrSummary } from '../store/ocr'
import { parsePageRanges } from '../store/pages'
import {
  addImageFiles,
  closeScanDialog,
  createPdfFromStaged,
  removeStaged,
  scanPage,
  useScanDialog
} from '../store/scan'
import { HOME_TAB_ID, useWorkspace } from '../store/workspace'
import { formatBytes } from './DocumentProperties'

const useStyles = makeStyles({
  content: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusMedium,
    border: `1px solid ${tokens.colorNeutralStroke2}`
  },
  row: { display: 'flex', gap: tokens.spacingHorizontalS, flexWrap: 'wrap', alignItems: 'center' },
  muted: { color: tokens.colorNeutralForeground3 },
  preset: { display: 'flex', flexDirection: 'column' },
  presetText: { paddingLeft: '28px', marginTop: '-4px', marginBottom: tokens.spacingVerticalXS },
  thumbs: { display: 'flex', gap: tokens.spacingHorizontalS, flexWrap: 'wrap', maxHeight: '220px', overflowY: 'auto' },
  thumb: {
    position: 'relative',
    width: '96px',
    borderRadius: tokens.borderRadiusMedium,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    overflow: 'hidden',
    backgroundColor: tokens.colorNeutralBackground3
  },
  thumbImage: { display: 'block', width: '100%' },
  thumbRemove: { position: 'absolute', top: '2px', right: '2px', minWidth: 0 },
  thumbLabel: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    padding: '0 6px',
    fontSize: tokens.fontSizeBase100,
    color: 'white',
    backgroundColor: 'rgba(0, 0, 0, 0.6)'
  },
  result: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS }
})

const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`

// --- Scan & OCR -------------------------------------------------------------

const languageName = (tag: string): string => {
  try {
    return new Intl.DisplayNames([navigator.language], { type: 'language' }).of(tag) ?? tag
  } catch {
    return tag
  }
}

function RecognizePanel({ tabId, onBack }: { tabId: string; onBack: (() => void) | null }): React.JSX.Element {
  const styles = useStyles()
  const info = useWorkspace((s) => s.documents[tabId])
  const [languages, setLanguages] = useState<string[] | null>(null)
  const [language, setLanguage] = useState('')
  const [skip, setSkip] = useState(true)
  const [scope, setScope] = useState<'all' | 'range'>('all')
  const [range, setRange] = useState('')
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<OcrSummary | null>(null)
  const stopped = useRef(false)

  useEffect(() => {
    let current = true
    void ocrLanguages().then((found) => {
      if (!current) return
      setLanguages(found)
      const wanted = navigator.language.toLowerCase()
      setLanguage(found.find((tag) => tag.toLowerCase() === wanted) ?? found.find((tag) => wanted.startsWith(tag.split('-')[0].toLowerCase())) ?? found[0] ?? '')
    })
    return () => {
      current = false
    }
  }, [])
  useEffect(
    () => () => {
      stopped.current = true
      window.api.ocrCancel()
    },
    []
  )
  if (!info) return <Text>The document is no longer open.</Text>

  const parsed = scope === 'range' ? parsePageRanges(range, info.pageCount) : null
  const rangeError = parsed && 'error' in parsed ? parsed.error : null

  const run = async (): Promise<void> => {
    setError(null)
    setSummary(null)
    setProgress(0)
    stopped.current = false
    setRunning(true)
    const outcome = await recognizeTab(
      tabId,
      { language, skipPagesWithText: skip, pages: parsed && 'pages' in parsed ? parsed.pages : null },
      setProgress,
      () => stopped.current
    )
    setRunning(false)
    if (outcome.ok) {
      setSummary(outcome.summary)
      if (outcome.summary.words > 0) {
        useWorkspace.getState().notify('info', 'Text recognized. Save the file to keep it.')
      }
    } else if (outcome.code !== 'cancelled') setError(outcome.message)
  }

  return (
    <>
      <DialogContent className={styles.content}>
      <Text>
        Recognize the text on the pages of <b>{info.name}</b> ({plural(info.pageCount, 'page')}) so they can be searched and copied.
        The words are added as an invisible layer; the pages look the same.
      </Text>
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {languages !== null && languages.length === 0 && (
        <MessageBar intent="error">
          <MessageBarBody>
            Windows text recognition is not available here. Install a language with text recognition under Settings, Time &amp; language,
            Language &amp; region.
          </MessageBarBody>
        </MessageBar>
      )}
      <div className={styles.section}>
        <Field label="Language of the text">
          <Select
            value={language}
            disabled={running || !languages || languages.length === 0}
            onChange={(_event, data) => setLanguage(data.value)}
          >
            {(languages ?? []).map((tag) => (
              <option key={tag} value={tag}>
                {languageName(tag)}
              </option>
            ))}
          </Select>
        </Field>
        <RadioGroup value={scope} onChange={(_event, data) => setScope(data.value as 'all' | 'range')} disabled={running}>
          <Radio value="all" label="All pages" />
          <Radio value="range" label="Only these pages" />
        </RadioGroup>
        {scope === 'range' && (
          <Field validationState={rangeError ? 'error' : 'none'} validationMessage={rangeError ?? undefined}>
            <Input value={range} placeholder="For example 1-3, 5" onChange={(_event, data) => setRange(data.value)} />
          </Field>
        )}
        <Checkbox
          checked={skip}
          disabled={running}
          label="Leave pages that already have text alone"
          onChange={(_event, data) => setSkip(data.checked === true)}
        />
      </div>
      {running && <ProgressBar value={progress} />}
      {summary && (
        <MessageBar intent={summary.words > 0 ? 'success' : 'info'}>
          <MessageBarBody>
            {summary.words > 0
              ? `Recognized ${plural(summary.words, 'word')} on ${plural(summary.pages, 'page')}.`
              : 'No pages needed text recognition.'}
            {summary.skipped > 0 ? ` ${plural(summary.skipped, 'page')} already had text.` : ''}
            {summary.words > 0 ? ' Try searching the document (Ctrl+F).' : ''}
          </MessageBarBody>
        </MessageBar>
      )}
      </DialogContent>
      <DialogActions>
        {onBack && (
          <Button appearance="subtle" disabled={running} onClick={onBack}>
            Back
          </Button>
        )}
        {running ? (
          <Button appearance="secondary" onClick={() => { stopped.current = true; window.api.ocrCancel() }}>
            Stop
          </Button>
        ) : (
          <Button appearance="secondary" onClick={closeScanDialog}>
            Close
          </Button>
        )}
        <Button
          appearance="primary"
          disabled={running || !languages || languages.length === 0 || !!rangeError}
          icon={running ? <Spinner size="tiny" /> : undefined}
          onClick={() => void run()}
        >
          Recognize text
        </Button>
      </DialogActions>
    </>
  )
}

export function ScanDialog(): React.JSX.Element | null {
  const styles = useStyles()
  const open = useScanDialog((s) => s.open)
  const staged = useScanDialog((s) => s.staged)
  const recognizeTab = useScanDialog((s) => s.recognizeTab)
  const activeTabId = useWorkspace((s) => s.activeTabId)
  const activeInfo = useWorkspace((s) => s.documents[s.activeTabId])
  const [target, setTarget] = useState<{ tabId: string; back: boolean } | null>(null)
  const [pageSize, setPageSize] = useState<'letter' | 'a4' | 'image'>('letter')
  const [thenRecognize, setThenRecognize] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [making, setMaking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setTarget(recognizeTab ? { tabId: recognizeTab, back: false } : null)
      setError(null)
    }
  }, [open, recognizeTab])
  if (!open) return null

  const scan = async (): Promise<void> => {
    setError(null)
    setScanning(true)
    const problem = await scanPage()
    setScanning(false)
    if (problem) setError(problem)
  }

  const make = async (): Promise<void> => {
    setMaking(true)
    const tabId = await createPdfFromStaged({ pageSize })
    setMaking(false)
    if (!tabId) return
    if (thenRecognize) setTarget({ tabId, back: false })
    else closeScanDialog()
  }

  return (
    <Dialog open onOpenChange={(_event, data) => !data.open && closeScanDialog()} modalType="modal">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{target ? 'Recognize text' : 'Scan & OCR'}</DialogTitle>
          {target ? (
            <RecognizePanel tabId={target.tabId} onBack={target.back ? () => setTarget(null) : null} />
          ) : (
            <>
              <DialogContent className={styles.content}>
                <div className={styles.section}>
                  <Text weight="semibold">Make a PDF from scans or images</Text>
                  <Text className={styles.muted} size={200}>
                    Scanning uses the Windows scan dialog, where you choose the scanner, colour and resolution. Add as many pages as you need.
                  </Text>
                  <div className={styles.row}>
                    <Button
                      icon={scanning ? <Spinner size="tiny" /> : <ScanCamera20Regular />}
                      disabled={scanning || making}
                      onClick={() => void scan()}
                    >
                      Scan a page…
                    </Button>
                    <Button icon={<DocumentAdd20Regular />} disabled={scanning || making} onClick={() => void addImageFiles()}>
                      Add image files…
                    </Button>
                  </div>
                  {error && (
                    <MessageBar intent="error">
                      <MessageBarBody>{error}</MessageBarBody>
                    </MessageBar>
                  )}
                  {staged.length > 0 && (
                    <>
                      <div className={styles.thumbs}>
                        {staged.map((page, index) => (
                          <div key={page.id} className={styles.thumb} title={page.name}>
                            <img className={styles.thumbImage} src={page.preview} alt={`Page ${index + 1}`} />
                            <span className={styles.thumbLabel}>{index + 1}</span>
                            <Button
                              className={styles.thumbRemove}
                              size="small"
                              appearance="subtle"
                              aria-label={`Remove page ${index + 1}`}
                              icon={<Dismiss16Regular />}
                              onClick={() => removeStaged(page.id)}
                            />
                          </div>
                        ))}
                      </div>
                      <div className={styles.row}>
                        <Field label="Page size">
                          <Select value={pageSize} onChange={(_event, data) => setPageSize(data.value as 'letter' | 'a4' | 'image')}>
                            <option value="letter">US Letter</option>
                            <option value="a4">A4</option>
                            <option value="image">Same as the image</option>
                          </Select>
                        </Field>
                      </div>
                      <Checkbox
                        checked={thenRecognize}
                        label="Recognize the text afterwards"
                        onChange={(_event, data) => setThenRecognize(data.checked === true)}
                      />
                      <div className={styles.row}>
                        <Button
                          appearance="primary"
                          disabled={making || scanning}
                          icon={making ? <Spinner size="tiny" /> : undefined}
                          onClick={() => void make()}
                        >
                          Create PDF from {plural(staged.length, 'page')}
                        </Button>
                      </div>
                    </>
                  )}
                </div>
                <div className={styles.section}>
                  <Text weight="semibold">Make an open document searchable</Text>
                  <Text className={styles.muted} size={200}>
                    {activeTabId !== HOME_TAB_ID && activeInfo
                      ? `Read the text on the pages of ${activeInfo.name}.`
                      : 'Open a scanned PDF first, then choose this again.'}
                  </Text>
                  <div className={styles.row}>
                    <Button
                      disabled={activeTabId === HOME_TAB_ID || !activeInfo}
                      onClick={() => setTarget({ tabId: activeTabId, back: true })}
                    >
                      Recognize text in this document…
                    </Button>
                  </div>
                </div>
              </DialogContent>
              <DialogActions>
                <Button appearance="secondary" onClick={closeScanDialog}>
                  Close
                </Button>
              </DialogActions>
            </>
          )}
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
