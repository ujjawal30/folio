import { useEffect, useState } from 'react'
import {
  Button,
  Checkbox,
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
import type { Converters } from '@shared/ipc'
import { exportTab, useExportPreset, type ExportKind, type ExportSummary } from '../../store/export'
import { parsePageRanges } from '../../store/pages'
import { useWorkspace } from '../../store/workspace'

const useStyles = makeStyles({
  form: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalM}` },
  title: { color: tokens.colorNeutralForeground3, letterSpacing: '0.04em' },
  muted: { color: tokens.colorNeutralForeground3 },
  detail: { paddingLeft: '28px', marginTop: '-4px', marginBottom: tokens.spacingVerticalXS },
  indented: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, paddingLeft: '28px', marginBottom: tokens.spacingVerticalS }
})

const OPTIONS: { kind: ExportKind; title: string; description: string }[] = [
  { kind: 'docx', title: 'Microsoft Word', description: 'Paragraphs, headings, tables and pictures rebuilt from the page. Layout is approximate.' },
  { kind: 'pptx', title: 'Microsoft PowerPoint', description: 'One slide per page.' },
  { kind: 'xlsx', title: 'Microsoft Excel', description: 'One sheet per page. Tables become cells; other text goes in column A.' },
  { kind: 'images', title: 'Image format', description: 'One picture of each page.' },
  { kind: 'txt', title: 'Text', description: 'The text only, in reading order.' }
]

const plural = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`

/** The Convert panel's content: pick the format, set its options, and export, all in place. */
export function ExportForm({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const info = useWorkspace((s) => s.documents[tabId])
  const preset = useExportPreset()
  const [kind, setKind] = useState<ExportKind>('docx')
  const [scope, setScope] = useState<'all' | 'range'>('all')
  const [range, setRange] = useState('')
  const [imageFormat, setImageFormat] = useState<'png' | 'jpeg'>('png')
  const [dpi, setDpi] = useState(150)
  const [slides, setSlides] = useState<'pictures' | 'editable'>('pictures')
  const [includeImages, setIncludeImages] = useState(true)
  const [useWord, setUseWord] = useState(false)
  const [converters, setConverters] = useState<Converters | null>(null)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<ExportSummary | null>(null)
  const [cancelled, setCancelled] = useState(false)

  // Choosing a format from the menu shows the panel with it already selected.
  useEffect(() => {
    if (preset.kind) setKind(preset.kind === 'docx-word' ? 'docx' : preset.kind)
  }, [preset.kind, preset.nonce])
  useEffect(() => {
    void window.api.converters().then(setConverters)
  }, [])
  if (!info) return null

  const parsed = scope === 'range' ? parsePageRanges(range, info.pageCount) : null
  const rangeError = parsed && 'error' in parsed ? parsed.error : null
  const wordAvailable = converters?.word === true

  const run = async (): Promise<void> => {
    setError(null)
    setSummary(null)
    setCancelled(false)
    setProgress(0)
    setRunning(true)
    const outcome = await exportTab(
      tabId,
      { kind: kind === 'docx' && useWord ? 'docx-word' : kind, range: scope === 'range' ? range : '', imageFormat, dpi, slides, includeImages },
      setProgress
    )
    setRunning(false)
    if (!outcome.ok) setError(outcome.message)
    else if (outcome.summary) setSummary(outcome.summary)
    else setCancelled(true)
  }

  const label = kind === 'docx' ? 'DOCX' : kind === 'pptx' ? 'PPTX' : kind === 'xlsx' ? 'XLSX' : kind === 'txt' ? 'text' : 'images'

  return (
    <div className={styles.form}>
      <Text className={styles.title} size={200} weight="semibold">
        EXPORT PDF TO
      </Text>
      <Text size={200} className={styles.muted}>
        Makes a copy of {info.name} in another format. The PDF itself is not changed.
      </Text>
      <RadioGroup value={kind} onChange={(_event, data) => setKind(data.value as ExportKind)} disabled={running}>
        {OPTIONS.map((option) => (
          <div key={option.kind}>
            <Radio value={option.kind} label={option.title} />
            {kind === option.kind && (
              <>
                <Text className={`${styles.muted} ${styles.detail}`} size={200} block>
                  {option.description}
                </Text>
                {option.kind === 'images' && (
                  <div className={styles.indented}>
                    <Select size="small" value={imageFormat} aria-label="Image format" onChange={(_event, data) => setImageFormat(data.value as 'png' | 'jpeg')}>
                      <option value="png">PNG (sharp, larger)</option>
                      <option value="jpeg">JPEG (smaller)</option>
                    </Select>
                    <Select size="small" value={String(dpi)} aria-label="Resolution" onChange={(_event, data) => setDpi(Number(data.value))}>
                      <option value="72">72 dpi (screen)</option>
                      <option value="150">150 dpi</option>
                      <option value="300">300 dpi (print)</option>
                    </Select>
                  </div>
                )}
                {option.kind === 'docx' && (
                  <div className={styles.indented}>
                    <Checkbox checked={includeImages} disabled={useWord} label="Include the pictures" onChange={(_event, data) => setIncludeImages(data.checked === true)} />
                    <Checkbox
                      checked={useWord && wordAvailable}
                      disabled={!wordAvailable}
                      label={wordAvailable ? 'Let Microsoft Word do the conversion (usually the best layout). Word opens and asks you to confirm.' : 'Microsoft Word is not installed, so it cannot be used'}
                      onChange={(_event, data) => setUseWord(data.checked === true)}
                    />
                  </div>
                )}
                {option.kind === 'pptx' && (
                  <div className={styles.indented}>
                    <Select size="small" value={slides} aria-label="Slides" onChange={(_event, data) => setSlides(data.value as 'pictures' | 'editable')}>
                      <option value="pictures">Slides that look like the pages</option>
                      <option value="editable">Editable text boxes and pictures</option>
                    </Select>
                    <Text className={styles.muted} size={200}>
                      {slides === 'pictures' ? 'Each slide is a picture of the page, with its text hidden underneath so it can be searched.' : 'Each line becomes a text box where it was on the page. Fonts and spacing are approximate.'}
                    </Text>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </RadioGroup>
      <RadioGroup value={scope} onChange={(_event, data) => setScope(data.value as 'all' | 'range')} disabled={running}>
        <Radio value="all" label={`All ${plural(info.pageCount, 'page')}`} />
        <Radio value="range" label="Only these pages" />
      </RadioGroup>
      {scope === 'range' && (
        <Field validationState={rangeError && range !== '' ? 'error' : 'none'} validationMessage={rangeError && range !== '' ? rangeError : undefined}>
          <Input size="small" value={range} placeholder="For example 1-3, 5" aria-label="Pages" onChange={(_event, data) => setRange(data.value)} />
        </Field>
      )}
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {running && <ProgressBar value={progress} />}
      {summary && (
        <MessageBar intent="success">
          <MessageBarBody>
            Saved {summary.what} to {summary.where}.
            {summary.report ? ` ${plural(summary.report.pages, 'page')}, ${plural(summary.report.words, 'word')}${summary.report.tables > 0 ? `, ${plural(summary.report.tables, 'table')}` : ''}${summary.report.images > 0 ? `, ${plural(summary.report.images, 'picture')}` : ''}.` : ''}
          </MessageBarBody>
        </MessageBar>
      )}
      {cancelled && (
        <MessageBar intent="info">
          <MessageBarBody>Nothing was saved.</MessageBarBody>
        </MessageBar>
      )}
      <Button appearance="primary" disabled={running || !!rangeError} icon={running ? <Spinner size="tiny" /> : undefined} onClick={() => void run()}>
        Convert to {label}
      </Button>
    </div>
  )
}
