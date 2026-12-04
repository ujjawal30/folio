import { useState } from 'react'
import { Input, makeStyles, Select, tokens } from '@fluentui/react-components'
import type { PanelFormId } from '@shared/tools'
import type { CompressReport, PageText, TextPosition } from '../../engine/types'
import { enterMode } from '../../store/actions'
import { compressTab, PRESETS, type PresetId } from '../../store/compress'
import { parsePageRanges } from '../../store/pages'
import { addTextToPages } from '../../store/stampText'
import { useWorkspace } from '../../store/workspace'
import { formatBytes } from '../../shell/DocumentProperties'
import { CheckOption, ChoiceList, ColorSwatches, FormSection, OpacityField, PageScopeField, PropertyGrid, PropertyRow, SizeField, StampPicker, type PageScope } from '../../ui/index'
import { STAMPS, useStampChoice } from '../markupTools'
import { AttachForm, BackgroundForm, ButtonForm, LinkForm } from './ContentForms'
import { ProtectForm, RedactApplyForm, RedactFindForm, SanitizeForm } from './SecurityForms'
import { TaskForm } from './TaskForm'

const useStyles = makeStyles({
  // Fluent's inputs and selects have a width of their own; inside a narrow panel they must give way to the column, or they run into each other and the panel scrolls sideways.
  trio: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: tokens.spacingHorizontalXS, '& .fui-Field, & .fui-Input, & .fui-Select': { minWidth: 0, maxWidth: '100%' }, '& .fui-Input, & .fui-Select': { width: '100%' } },
  fill: { '& .fui-Input, & .fui-Select': { width: '100%', minWidth: 0 } }
})

/** "All pages" or a typed range; resolves to the pages (null for all) or an error to show. */
export function usePageScope(pageCount: number): {
  field: React.JSX.Element
  pages: number[] | null
  error: string | null
} {
  const [value, setValue] = useState<PageScope>({ scope: 'all', range: '' })
  const all = value.scope === 'all'
  const parsed = all ? null : parsePageRanges(value.range, pageCount)
  const error = parsed && 'error' in parsed ? parsed.error : null
  const field = <PageScopeField pageCount={pageCount} value={value} onChange={setValue} error={error} />
  return { field, pages: parsed && 'pages' in parsed ? parsed.pages : null, error: all ? null : error }
}

const POSITIONS: { id: TextPosition; label: string }[] = [
  { id: 'bottom-right', label: 'Bottom right' },
  { id: 'bottom-center', label: 'Bottom centre' },
  { id: 'bottom-left', label: 'Bottom left' },
  { id: 'top-right', label: 'Top right' },
  { id: 'top-center', label: 'Top centre' },
  { id: 'top-left', label: 'Top left' }
]

const item = (text: string, position: TextPosition, size: number): PageText => ({ text, position, size, color: [0, 0, 0], opacity: 1, angle: 0, margin: 28 })

/** "#RRGGBB" as the 0 to 1 channels the page text uses. */
const channels = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255]

function HeaderFooterForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const styles = useStyles()
  const [header, setHeader] = useState(['', '', ''])
  const [footer, setFooter] = useState(['', '{page}', ''])
  const [size, setSize] = useState(10)
  const [busy, setBusy] = useState(false)
  const scope = usePageScope(pageCount)
  const set = (list: string[], at: number, value: string): string[] => list.map((text, index) => (index === at ? value : text))
  const any = [...header, ...footer].some((text) => text.trim() !== '')

  const apply = async (): Promise<void> => {
    setBusy(true)
    await addTextToPages(tabId, 'Add header and footer', {
      pages: scope.pages,
      items: [
        item(header[0], 'top-left', size),
        item(header[1], 'top-center', size),
        item(header[2], 'top-right', size),
        item(footer[0], 'bottom-left', size),
        item(footer[1], 'bottom-center', size),
        item(footer[2], 'bottom-right', size)
      ]
    })
    setBusy(false)
  }

  const trio = (label: string, values: string[], update: (next: string[]) => void): React.JSX.Element => (
    <div className={styles.trio}>
      {['Left', 'Centre', 'Right'].map((place, index) => (
        <Input key={place} size="small" placeholder={place} aria-label={`${label}, ${place.toLowerCase()}`} value={values[index]} onChange={(_event, data) => update(set(values, index, data.value))} />
      ))}
    </div>
  )

  return (
    <TaskForm applyLabel="Add header and footer" onApply={() => void apply()} disabled={!any || !!scope.error} busy={busy}>
      <FormSection title="Header">{trio('Header', header, setHeader)}</FormSection>
      <FormSection title="Footer" description={`{page} is the page number, {pages} the page count and {date} today's date.`}>
        {trio('Footer', footer, setFooter)}
      </FormSection>
      <FormSection title="Text">
        <PropertyGrid>
          <PropertyRow label="Text size">
            <SizeField kind="text" value={size} onChange={setSize} options={[8, 9, 10, 11, 12, 14]} />
          </PropertyRow>
        </PropertyGrid>
      </FormSection>
      <FormSection title="Pages" last>
        {scope.field}
      </FormSection>
    </TaskForm>
  )
}

/** The watermark colours: the four it always had, and any other. */
const WATERMARK_COLOURS = ['#808080', '#D91A1A', '#1A59CC', '#000000']

function WatermarkForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const styles = useStyles()
  const [text, setText] = useState('DRAFT')
  const [size, setSize] = useState(72)
  const [opacity, setOpacity] = useState(0.25)
  const [angle, setAngle] = useState(45)
  const [color, setColor] = useState('#808080')
  const [busy, setBusy] = useState(false)
  const scope = usePageScope(pageCount)

  const apply = async (): Promise<void> => {
    setBusy(true)
    await addTextToPages(tabId, 'Add watermark', {
      pages: scope.pages,
      items: [{ text, position: 'center', size, color: channels(color), opacity, angle, margin: 0 }]
    })
    setBusy(false)
  }

  return (
    <TaskForm applyLabel="Add watermark" onApply={() => void apply()} disabled={text.trim() === '' || !!scope.error} busy={busy}>
      <FormSection title="Text">
        <Input size="small" aria-label="Watermark text" value={text} onChange={(_event, data) => setText(data.value)} />
      </FormSection>
      <FormSection title="Look">
        <PropertyGrid>
          <PropertyRow label="Colour" stacked>
            <ColorSwatches colors={WATERMARK_COLOURS} value={color} onChange={setColor} custom />
          </PropertyRow>
          <PropertyRow label="Opacity">
            <OpacityField value={opacity} onChange={setOpacity} />
          </PropertyRow>
          <PropertyRow label="Text size">
            <SizeField kind="text" value={size} onChange={setSize} options={[36, 48, 72, 96, 120]} />
          </PropertyRow>
          <PropertyRow label="Angle">
            <Select size="small" className={styles.fill} aria-label="Angle" value={String(angle)} onChange={(_event, data) => setAngle(Number(data.value))}>
              <option value="45">Diagonal up</option>
              <option value="0">Straight</option>
              <option value="-45">Diagonal down</option>
            </Select>
          </PropertyRow>
        </PropertyGrid>
      </FormSection>
      <FormSection title="Pages" last>
        {scope.field}
      </FormSection>
    </TaskForm>
  )
}

function BatesForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const styles = useStyles()
  const [prefix, setPrefix] = useState('')
  const [suffix, setSuffix] = useState('')
  const [start, setStart] = useState('1')
  const [digits, setDigits] = useState(6)
  const [position, setPosition] = useState<TextPosition>('bottom-right')
  const [busy, setBusy] = useState(false)
  const scope = usePageScope(pageCount)
  const first = Number.parseInt(start, 10)
  const startValid = Number.isFinite(first) && first >= 0

  const apply = async (): Promise<void> => {
    setBusy(true)
    await addTextToPages(tabId, 'Add Bates numbers', {
      pages: scope.pages,
      bates: { start: first, digits },
      items: [item(`${prefix}{bates}${suffix}`, position, 10)]
    })
    setBusy(false)
  }

  return (
    <TaskForm applyLabel="Add Bates numbers" onApply={() => void apply()} disabled={!startValid || !!scope.error} busy={busy}>
      <FormSection title="Number">
        <PropertyGrid>
          <PropertyRow label="Before the number">
            <Input size="small" className={styles.fill} aria-label="Before the number" value={prefix} onChange={(_event, data) => setPrefix(data.value)} />
          </PropertyRow>
          <PropertyRow label="After the number">
            <Input size="small" className={styles.fill} aria-label="After the number" value={suffix} onChange={(_event, data) => setSuffix(data.value)} />
          </PropertyRow>
          <PropertyRow label="Start at" hint={startValid ? undefined : 'Enter a number, 0 or more.'}>
            <Input size="small" className={styles.fill} aria-label="Start at" value={start} onChange={(_event, data) => setStart(data.value.replace(/\D/g, ''))} />
          </PropertyRow>
          <PropertyRow label="Digits">
            <Select size="small" className={styles.fill} aria-label="Digits" value={String(digits)} onChange={(_event, data) => setDigits(Number(data.value))}>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </PropertyRow>
          <PropertyRow label="Position">
            <Select size="small" className={styles.fill} aria-label="Position" value={position} onChange={(_event, data) => setPosition(data.value as TextPosition)}>
              {POSITIONS.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </Select>
          </PropertyRow>
        </PropertyGrid>
      </FormSection>
      <FormSection title="Pages" last>
        {scope.field}
      </FormSection>
    </TaskForm>
  )
}

const plural = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`

function CompressForm({ tabId }: { tabId: string }): React.JSX.Element {
  const info = useWorkspace((s) => s.documents[tabId])
  const busy = useWorkspace((s) => s.views[tabId]?.busy ?? false)
  const [preset, setPreset] = useState<PresetId>('balanced')
  const [hidden, setHidden] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ report: CompressReport | null } | null>(null)
  if (!info) return <></>

  const run = async (): Promise<void> => {
    setError(null)
    setResult(null)
    const outcome = await compressTab(tabId, preset, hidden)
    if (outcome.ok) setResult({ report: outcome.report })
    else setError(outcome.message)
  }
  const report = result?.report ?? null
  const saved = report ? Math.max(0, Math.round((1 - report.after / report.before) * 100)) : 0

  return (
    <TaskForm
      applyLabel="Reduce file size"
      onApply={() => void run()}
      busy={busy}
      notices={[
        error ? { intent: 'danger', text: error } : null,
        result
          ? {
              intent: report ? 'success' : 'info',
              text: report
                ? `Reduced from ${formatBytes(report.before)} to ${formatBytes(report.after)}${saved > 0 ? ` (${saved}% smaller)` : ''}. ${report.imagesSeen > 0 ? `${report.imagesChanged} of ${plural(report.imagesSeen, 'image')} recompressed. ` : ''}Save the file to keep it.`
                : 'This file is already as small as these settings can make it. Try a stronger setting.'
            }
          : null
      ]}
    >
      <FormSection title="Quality" description={`${info.name} is ${formatBytes(info.fileSize)} on disk. The change applies to the open document and can be undone.`}>
        <ChoiceList choices={PRESETS.map((choice) => ({ id: choice.id, title: choice.title, description: choice.description }))} value={preset} onChange={(id) => setPreset(id as PresetId)} label="Quality" />
      </FormSection>
      <FormSection last>
        <CheckOption label="Also remove hidden information" checked={hidden} onChange={setHidden} />
      </FormSection>
    </TaskForm>
  )
}

function StampForm({ tabId }: { tabId: string }): React.JSX.Element {
  const stamp = useStampChoice((s) => s.stamp)
  const setStamp = useStampChoice((s) => s.setStamp)
  const active = useWorkspace((s) => s.views[tabId]?.tool === 'stamp')
  return (
    <TaskForm>
      <FormSection title="Stamp" description="Choose a stamp, then click the page where it goes." last>
        <StampPicker
          variant="grid"
          stamps={STAMPS}
          value={active ? stamp : ''}
          onChange={(name) => {
            setStamp(name as (typeof STAMPS)[number])
            useWorkspace.getState().patchView(tabId, { panTool: false })
            enterMode(tabId, 'comment', 'stamp')
          }}
        />
      </FormSection>
    </TaskForm>
  )
}

/** The option forms that open inside a tool panel. */
export function ToolForm({ id, tabId }: { id: PanelFormId; tabId: string }): React.JSX.Element | null {
  const pageCount = useWorkspace((s) => s.documents[tabId]?.pageCount ?? 0)
  if (pageCount === 0) return null
  switch (id) {
    case 'header-footer':
      return <HeaderFooterForm tabId={tabId} pageCount={pageCount} />
    case 'watermark':
      return <WatermarkForm tabId={tabId} pageCount={pageCount} />
    case 'bates':
      return <BatesForm tabId={tabId} pageCount={pageCount} />
    case 'link':
      return <LinkForm tabId={tabId} pageCount={pageCount} />
    case 'button':
      return <ButtonForm tabId={tabId} pageCount={pageCount} />
    case 'attach':
      return <AttachForm tabId={tabId} />
    case 'background':
      return <BackgroundForm tabId={tabId} pageCount={pageCount} />
    case 'compress':
      return <CompressForm tabId={tabId} />
    case 'stamp':
      return <StampForm tabId={tabId} />
    case 'protect':
      return <ProtectForm tabId={tabId} />
    case 'sanitize':
      return <SanitizeForm tabId={tabId} />
    case 'redact-find':
      return <RedactFindForm tabId={tabId} />
    case 'redact-apply':
      return <RedactApplyForm tabId={tabId} />
  }
}
