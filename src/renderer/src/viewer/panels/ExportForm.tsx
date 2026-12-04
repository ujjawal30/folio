import { useEffect, useState } from 'react'
import { makeStyles, Select, Text, tokens } from '@fluentui/react-components'
import type { Converters } from '@shared/ipc'
import { exportTab, useExportPreset, type ExportKind, type ExportSummary } from '../../store/export'
import { parsePageRanges } from '../../store/pages'
import { useWorkspace } from '../../store/workspace'
import { CheckOption, ChoiceList, FormSection, PageScopeField, type PageScope } from '../../ui/index'
import { TaskForm } from './TaskForm'

const useStyles = makeStyles({
  muted: { color: tokens.colorNeutralForeground3 },
  fill: { '& .fui-Select': { width: '100%', minWidth: 0 } }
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
  const [pages, setPages] = useState<PageScope>({ scope: 'all', range: '' })
  const { scope, range } = pages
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
    <TaskForm
      applyLabel={`Convert to ${label}`}
      onApply={() => void run()}
      disabled={!!rangeError}
      busy={running}
      progress={running ? progress : null}
      notices={[
        error ? { intent: 'danger', text: error } : null,
        summary
          ? {
              intent: 'success',
              text: `Saved ${summary.what} to ${summary.where}.${summary.report ? ` ${plural(summary.report.pages, 'page')}, ${plural(summary.report.words, 'word')}${summary.report.tables > 0 ? `, ${plural(summary.report.tables, 'table')}` : ''}${summary.report.images > 0 ? `, ${plural(summary.report.images, 'picture')}` : ''}.` : ''}`
            }
          : null,
        cancelled ? { intent: 'info', text: 'Nothing was saved.' } : null
      ]}
    >
      <FormSection title="Export to" description={`Makes a copy of ${info.name} in another format. The PDF itself is not changed.`}>
        <ChoiceList
          label="Format"
          describe="chosen"
          disabled={running}
          value={kind}
          onChange={(id) => setKind(id as ExportKind)}
          choices={OPTIONS.map((option) => ({
            id: option.kind,
            title: option.title,
            description: option.description,
            children:
              option.kind === 'images' ? (
                <>
                  <Select size="small" className={styles.fill} value={imageFormat} aria-label="Image format" onChange={(_event, data) => setImageFormat(data.value as 'png' | 'jpeg')}>
                    <option value="png">PNG (sharp, larger)</option>
                    <option value="jpeg">JPEG (smaller)</option>
                  </Select>
                  <Select size="small" className={styles.fill} value={String(dpi)} aria-label="Resolution" onChange={(_event, data) => setDpi(Number(data.value))}>
                    <option value="72">72 dpi (screen)</option>
                    <option value="150">150 dpi</option>
                    <option value="300">300 dpi (print)</option>
                  </Select>
                </>
              ) : option.kind === 'docx' ? (
                <>
                  <CheckOption label="Include the pictures" checked={includeImages} disabled={useWord} onChange={setIncludeImages} />
                  <CheckOption
                    label={wordAvailable ? 'Let Microsoft Word do the conversion (usually the best layout). Word opens and asks you to confirm.' : 'Microsoft Word is not installed, so it cannot be used'}
                    checked={useWord && wordAvailable}
                    disabled={!wordAvailable}
                    onChange={setUseWord}
                  />
                </>
              ) : option.kind === 'pptx' ? (
                <>
                  <Select size="small" className={styles.fill} value={slides} aria-label="Slides" onChange={(_event, data) => setSlides(data.value as 'pictures' | 'editable')}>
                    <option value="pictures">Slides that look like the pages</option>
                    <option value="editable">Editable text boxes and pictures</option>
                  </Select>
                  <Text className={styles.muted} size={200}>
                    {slides === 'pictures' ? 'Each slide is a picture of the page, with its text hidden underneath so it can be searched.' : 'Each line becomes a text box where it was on the page. Fonts and spacing are approximate.'}
                  </Text>
                </>
              ) : undefined
          }))}
        />
      </FormSection>
      <FormSection title="Pages" last>
        <PageScopeField pageCount={info.pageCount} value={pages} onChange={setPages} error={rangeError} disabled={running} />
      </FormSection>
    </TaskForm>
  )
}
