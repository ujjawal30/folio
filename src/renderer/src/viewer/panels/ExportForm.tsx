import { useEffect, useState } from 'react'
import { makeStyles, Text, tokens } from '@fluentui/react-components'
import type { Converters } from '@shared/ipc'
import { EXPORT_KINDS, exportTab, openExportDialog, type ExportKind, type ExportSummary } from '../../store/export'
import { parsePageRanges } from '../../store/pages'
import { useWorkspace } from '../../store/workspace'
import { CheckOption, ChoiceList, FormSection, PageScopeField, PropertyGrid, PropertyRow, Segmented, type PageScope } from '../../ui/index'
import { AppliesTo, plural, TaskForm } from './TaskForm'

const useStyles = makeStyles({
  muted: { color: tokens.colorNeutralForeground3 }
})

const OPTIONS: { kind: ExportKind; title: string; description: string }[] = [
  { kind: 'docx', title: 'Microsoft Word', description: 'Paragraphs, headings, tables and images rebuilt from the page. Layout is approximate.' },
  { kind: 'pptx', title: 'Microsoft PowerPoint', description: 'One slide per page.' },
  { kind: 'xlsx', title: 'Microsoft Excel', description: 'One sheet per page. Tables become cells; other text goes in column A.' },
  { kind: 'images', title: 'Images (PNG or JPEG)', description: 'One image of each page.' },
  { kind: 'txt', title: 'Plain text', description: 'The text only, in reading order.' }
]

/** The Convert panel's content: pick the format, set its options, and export, all in place. */
export function ExportForm({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const info = useWorkspace((s) => s.documents[tabId])
  // The format is the view's open form, so the toolbar's buttons and the panel's title follow it (Export is none chosen yet, showing Word).
  const asked = useWorkspace((s) => s.views[tabId]?.openForm)
  const kind: ExportKind = EXPORT_KINDS.find((k) => k === asked) ?? 'docx'
  const setKind = (next: ExportKind): void => openExportDialog(tabId, next)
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

  const label = kind === 'docx' ? 'Word' : kind === 'pptx' ? 'PowerPoint' : kind === 'xlsx' ? 'Excel' : kind === 'txt' ? 'text' : 'images'

  return (
    <TaskForm
      applyLabel={`Convert to ${label}`}
      onApply={() => void run()}
      summary="Saves a copy. The PDF itself isn’t changed."
      disabledReason={rangeError ?? undefined}
      disabled={!!rangeError}
      busy={running}
      progress={running ? progress : null}
      notices={[
        error ? { intent: 'danger', text: error } : null,
        summary
          ? {
              intent: 'success',
              text: `Saved ${summary.what} to ${summary.where}.${summary.report ? ` ${plural(summary.report.pages, 'page')}, ${plural(summary.report.words, 'word')}${summary.report.tables > 0 ? `, ${plural(summary.report.tables, 'table')}` : ''}${summary.report.images > 0 ? `, ${plural(summary.report.images, 'image')}` : ''}.` : ''}`
            }
          : null,
        cancelled ? { intent: 'info', text: 'Conversion canceled. Nothing was saved.' } : null
      ]}
    >
      <AppliesTo tabId={tabId} />
      <FormSection title="Convert to">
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
                  <PropertyGrid>
                    <PropertyRow label="Format">
                      <Segmented
                        fill
                        label="Image format"
                        items={[
                          { label: 'PNG (sharper, larger files)', text: 'PNG', pressed: imageFormat === 'png', onClick: () => setImageFormat('png') },
                          { label: 'JPEG (smaller)', text: 'JPEG', pressed: imageFormat === 'jpeg', onClick: () => setImageFormat('jpeg') }
                        ]}
                      />
                    </PropertyRow>
                    <PropertyRow label="Resolution" hint="Dots per inch (DPI)">
                      <Segmented
                        fill
                        label="Resolution"
                        items={[
                          { label: '72 DPI (screen)', text: '72', pressed: dpi === 72, onClick: () => setDpi(72) },
                          { label: '150 DPI', text: '150', pressed: dpi === 150, onClick: () => setDpi(150) },
                          { label: '300 DPI (print)', text: '300', pressed: dpi === 300, onClick: () => setDpi(300) }
                        ]}
                      />
                    </PropertyRow>
                  </PropertyGrid>
                  <Text className={styles.muted} size={200}>
                    {`${imageFormat === 'png' ? 'Sharp, larger files.' : 'Smaller files.'} ${dpi === 72 ? 'Screen quality.' : dpi === 300 ? 'Print quality.' : ''}`}
                  </Text>
                </>
              ) : option.kind === 'docx' ? (
                <>
                  <CheckOption label="Include the images" checked={includeImages} disabled={useWord} onChange={setIncludeImages} />
                  <CheckOption
                    label="Let Microsoft Word do the conversion"
                    description={wordAvailable ? 'Usually gives the best layout. Word opens and asks you to confirm.' : 'Microsoft Word is not installed on this computer.'}
                    checked={useWord && wordAvailable}
                    disabled={!wordAvailable}
                    onChange={setUseWord}
                  />
                </>
              ) : option.kind === 'pptx' ? (
                <>
                  <Segmented
                    fill
                    label="Slides"
                    items={[
                      { label: 'Slides that look like the pages', text: 'Like the pages', pressed: slides === 'pictures', onClick: () => setSlides('pictures') },
                      { label: 'Editable text boxes and images', text: 'Editable', pressed: slides === 'editable', onClick: () => setSlides('editable') }
                    ]}
                  />
                  <Text className={styles.muted} size={200}>
                    {slides === 'pictures' ? 'Each slide is an image of the page, with its text hidden underneath so it can be searched.' : 'Each line becomes a text box where it was on the page. Fonts and spacing are approximate.'}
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
