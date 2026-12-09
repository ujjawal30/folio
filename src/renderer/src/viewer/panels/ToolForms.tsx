import { useState } from 'react'
import { Input, Text, tokens } from '@fluentui/react-components'
import type { PanelFormId } from '@shared/tools'
import type { CompressReport, PageText, TextPosition } from '../../engine/types'
import { enterMode } from '../../store/actions'
import { compressTab, PRESETS, type PresetId } from '../../store/compress'
import { parsePageRanges } from '../../store/pages'
import { addTextToPages } from '../../store/stampText'
import { useWorkspace } from '../../store/workspace'
import { formatBytes } from '../../shell/DocumentProperties'
import { CheckOption, ChoiceList, FormSection, NumberField, OpacityField, PageScopeField, PositionGrid, PropertyGrid, PropertyRow, Segmented, StampPicker, type PageScope } from '../../ui/index'
import { STAMPS, stampColour, useStampChoice } from '../markupTools'
import { AttachForm, BackgroundForm, ButtonForm, LinkForm } from './ContentForms'
import { ProtectForm, RedactApplyForm, RedactFindForm, SanitizeForm } from './SecurityForms'
import { AppliesTo, plural, TaskForm } from './TaskForm'
import { TextStyleFields, type TextStyle } from './TextStyleFields'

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

/** The standard font family each family key of the text-style block stands for. */
const FONT_OF: Record<string, NonNullable<PageText['font']>> = { 'std:Helvetica': 'Helvetica', 'std:Times': 'Times', 'std:Courier': 'Courier' }

const textStyle = (size: number, color = '#000000'): TextStyle => ({ family: 'std:Helvetica', size, bold: false, italic: false, underline: false, color })

/** "#RRGGBB" as the 0 to 1 channels the page text uses. */
const channels = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255]

/** One piece of page text in the style chosen in the form. */
const item = (text: string, position: TextPosition, style: TextStyle, extra: Partial<PageText> = {}): PageText => ({
  text,
  position,
  size: style.size,
  color: channels(style.color),
  opacity: 1,
  angle: 0,
  margin: 28,
  font: FONT_OF[style.family] ?? 'Helvetica',
  bold: style.bold,
  italic: style.italic,
  underline: style.underline,
  ...extra
})

/** The line under a form that says what its button will do to the pages. */
const addsTo = (pages: number[] | null, pageCount: number): string => (pages ? `Adds to ${plural(pages.length, 'page')}` : `Adds to all ${plural(pageCount, 'page')}`)

const PLACES = ['Left', 'Center', 'Right']

function HeaderFooterForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const [header, setHeader] = useState(['', '', ''])
  const [footer, setFooter] = useState(['', '{page}', ''])
  const [style, setStyle] = useState<TextStyle>(textStyle(10))
  const [busy, setBusy] = useState(false)
  const scope = usePageScope(pageCount)
  const set = (list: string[], at: number, value: string): string[] => list.map((text, index) => (index === at ? value : text))
  const any = [...header, ...footer].some((text) => text.trim() !== '')

  const apply = async (): Promise<void> => {
    setBusy(true)
    await addTextToPages(tabId, 'Add header and footer', {
      pages: scope.pages,
      items: [
        item(header[0], 'top-left', style),
        item(header[1], 'top-center', style),
        item(header[2], 'top-right', style),
        item(footer[0], 'bottom-left', style),
        item(footer[1], 'bottom-center', style),
        item(footer[2], 'bottom-right', style)
      ]
    })
    setBusy(false)
  }

  const rows = (label: string, values: string[], update: (next: string[]) => void): React.JSX.Element => (
    <PropertyGrid>
      {PLACES.map((place, index) => (
        <PropertyRow key={place} label={place}>
          <Input size="small" aria-label={`${label}, ${place.toLowerCase()}`} value={values[index]} onChange={(_event, data) => update(set(values, index, data.value))} />
        </PropertyRow>
      ))}
    </PropertyGrid>
  )

  return (
    <TaskForm applyLabel="Add header and footer" onApply={() => void apply()} disabled={!any || !!scope.error} busy={busy} summary={addsTo(scope.pages, pageCount)} disabledReason={!any ? 'Type something in a header or footer first.' : (scope.error ?? undefined)}>
      <AppliesTo tabId={tabId} />
      <FormSection title="Header">{rows('Header', header, setHeader)}</FormSection>
      <FormSection title="Footer" description={`{page} is the page number, {pages} the page count and {date} today’s date.`}>
        {rows('Footer', footer, setFooter)}
      </FormSection>
      <FormSection title="Text style">
        <TextStyleFields value={style} onChange={setStyle} fonts="standard" />
      </FormSection>
      <FormSection title="Pages" last>
        {scope.field}
      </FormSection>
    </TaskForm>
  )
}

/** The angles a watermark is offered at. */
const ANGLES: { angle: number; label: string; short: string }[] = [
  { angle: 45, label: 'Rising diagonal', short: '↗ 45°' },
  { angle: 0, label: 'Horizontal', short: 'Flat' },
  { angle: -45, label: 'Falling diagonal', short: '↘ 45°' }
]

function WatermarkForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const [text, setText] = useState('DRAFT')
  const [style, setStyle] = useState<TextStyle>(textStyle(72, '#7A7574'))
  const [opacity, setOpacity] = useState(0.25)
  const [angle, setAngle] = useState(45)
  const [busy, setBusy] = useState(false)
  const scope = usePageScope(pageCount)

  const apply = async (): Promise<void> => {
    setBusy(true)
    await addTextToPages(tabId, 'Add watermark', { pages: scope.pages, items: [item(text, 'center', style, { opacity, angle, margin: 0 })] })
    setBusy(false)
  }

  return (
    <TaskForm applyLabel="Add watermark" onApply={() => void apply()} disabled={text.trim() === '' || !!scope.error} busy={busy} summary={addsTo(scope.pages, pageCount)} disabledReason={text.trim() === '' ? 'Type the watermark text first.' : (scope.error ?? undefined)}>
      <AppliesTo tabId={tabId} />
      <FormSection title="Watermark text">
        <Input size="small" aria-label="Watermark text" value={text} onChange={(_event, data) => setText(data.value)} />
      </FormSection>
      <FormSection title="Style">
        <TextStyleFields value={style} onChange={setStyle} fonts="standard" />
      </FormSection>
      <FormSection title="Appearance">
        <PropertyGrid>
          <PropertyRow label="Opacity">
            <OpacityField value={opacity} onChange={setOpacity} />
          </PropertyRow>
          <PropertyRow label="Angle">
            <Segmented fill label="Angle" items={ANGLES.map((choice) => ({ label: choice.label, text: choice.short, pressed: angle === choice.angle, onClick: () => setAngle(choice.angle) }))} />
          </PropertyRow>
        </PropertyGrid>
      </FormSection>
      <FormSection title="Pages" last>
        {scope.field}
      </FormSection>
    </TaskForm>
  )
}

/** Where a header or footer text can go: the top and the bottom of the page, not the middle. */
const EDGE_PLACES: readonly string[] = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right']

function BatesForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const [prefix, setPrefix] = useState('')
  const [suffix, setSuffix] = useState('')
  const [startNumber, setStart] = useState<number | null>(1)
  const start = startNumber ?? 0
  const [digits, setDigits] = useState(6)
  const [position, setPosition] = useState<TextPosition>('bottom-right')
  const [style, setStyle] = useState<TextStyle>(textStyle(10))
  const [busy, setBusy] = useState(false)
  const scope = usePageScope(pageCount)

  const apply = async (): Promise<void> => {
    setBusy(true)
    await addTextToPages(tabId, 'Add Bates numbers', {
      pages: scope.pages,
      bates: { start, digits },
      items: [item(`${prefix}{bates}${suffix}`, position, style)]
    })
    setBusy(false)
  }

  return (
    <TaskForm applyLabel="Add Bates numbers" onApply={() => void apply()} disabled={startNumber === null || !!scope.error} busy={busy} summary={addsTo(scope.pages, pageCount)} disabledReason={startNumber === null ? 'Enter a starting number, 0 or higher.' : (scope.error ?? undefined)}>
      <AppliesTo tabId={tabId} />
      <FormSection title="Number">
        <PropertyGrid>
          <PropertyRow label="Prefix">
            <Input size="small" aria-label="Prefix" value={prefix} onChange={(_event, data) => setPrefix(data.value)} />
          </PropertyRow>
          <PropertyRow label="Suffix">
            <Input size="small" aria-label="Suffix" value={suffix} onChange={(_event, data) => setSuffix(data.value)} />
          </PropertyRow>
          <PropertyRow label="Start at">
            <NumberField fill label="Start at" value={startNumber} min={0} max={999999999} digits={0} step={1} onChange={setStart} onClear={() => setStart(null)} />
          </PropertyRow>
          <PropertyRow label="Number of digits">
            <NumberField fill label="Number of digits" value={digits} min={1} max={9} digits={0} step={1} onChange={setDigits} />
          </PropertyRow>
        </PropertyGrid>
        <Text size={200} style={{ color: tokens.colorNeutralForeground3 }} data-bates-preview>
          {`Looks like ${prefix}${String(start).padStart(digits, '0')}${suffix}`}
        </Text>
      </FormSection>
      <FormSection title="Position">
        <PositionGrid value={position} onChange={(place) => setPosition(place as TextPosition)} allowed={EDGE_PLACES} />
      </FormSection>
      <FormSection title="Text style">
        <TextStyleFields value={style} onChange={setStyle} fonts="standard" />
      </FormSection>
      <FormSection title="Pages" last>
        {scope.field}
      </FormSection>
    </TaskForm>
  )
}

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
      applyLabel="Reduce size"
      onApply={() => void run()}
      summary="Reduces the size of this document. You can undo it."
      busy={busy}
      notices={[
        error ? { intent: 'danger', text: error } : null,
        result
          ? {
              intent: report ? 'success' : 'info',
              text: report
                ? `Reduced from ${formatBytes(report.before)} to ${formatBytes(report.after)}${saved > 0 ? ` (${saved}% smaller)` : ''}. ${report.imagesSeen > 0 ? `${report.imagesChanged} of ${plural(report.imagesSeen, 'image')} recompressed. ` : ''}Save to keep the change.`
                : 'This file is already as small as this quality level allows. Try a lower quality setting.'
            }
          : null
      ]}
    >
      <AppliesTo tabId={tabId} />
      <FormSection title="Quality" description={`Current size: ${formatBytes(info.fileSize)}.`}>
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
      <AppliesTo tabId={tabId} />
      <FormSection title="Stamp" description="Choose a stamp, then click the page to place it." last>
        <StampPicker
          variant="grid"
          colourOf={stampColour}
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
