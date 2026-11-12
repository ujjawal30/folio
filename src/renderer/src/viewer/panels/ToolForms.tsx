import { useState } from 'react'
import { Button, Checkbox, Field, Input, makeStyles, MessageBar, MessageBarBody, Radio, RadioGroup, Select, Spinner, Text, tokens } from '@fluentui/react-components'
import type { PanelFormId } from '@shared/tools'
import type { CompressReport, PageText, TextPosition } from '../../engine/types'
import { enterMode } from '../../store/actions'
import { compressTab, PRESETS, type PresetId } from '../../store/compress'
import { parsePageRanges } from '../../store/pages'
import { addTextToPages } from '../../store/stampText'
import { useWorkspace } from '../../store/workspace'
import { formatBytes } from '../../shell/DocumentProperties'
import { STAMPS, useStampChoice } from '../markupTools'
import { AttachForm, BackgroundForm, ButtonForm, LinkForm } from './ContentForms'
import { ProtectForm, RedactApplyForm, RedactFindForm, SanitizeForm } from './SecurityForms'

const useStyles = makeStyles({
  form: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalM} ${tokens.spacingHorizontalXXL}` },
  // Fluent's inputs and selects have a width of their own; inside a narrow panel they must give way to the column, or they run into each other and the panel scrolls sideways.
  row: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: tokens.spacingHorizontalXS, '& .fui-Field, & .fui-Input, & .fui-Select': { minWidth: 0, maxWidth: '100%' }, '& .fui-Input, & .fui-Select': { width: '100%' } },
  two: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalS, '& .fui-Field, & .fui-Input, & .fui-Select': { minWidth: 0, maxWidth: '100%' }, '& .fui-Input, & .fui-Select': { width: '100%' } },
  muted: { color: tokens.colorNeutralForeground3 },
  stamps: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS },
  presetText: { paddingLeft: '28px', marginTop: '-4px', marginBottom: tokens.spacingVerticalXS }
})

/** "All pages" or a typed range; resolves to the pages (null for all) or an error to show. */
export function usePageScope(pageCount: number): {
  field: React.JSX.Element
  pages: number[] | null
  error: string | null
} {
  const [all, setAll] = useState(true)
  const [range, setRange] = useState('')
  const parsed = all ? null : parsePageRanges(range, pageCount)
  const error = parsed && 'error' in parsed ? parsed.error : null
  const field = (
    <Field label="Pages" validationState={error && range !== '' ? 'error' : 'none'} validationMessage={error && range !== '' ? error : undefined}>
      <RadioGroup layout="horizontal" value={all ? 'all' : 'range'} onChange={(_event, data) => setAll(data.value === 'all')}>
        <Radio value="all" label="All" />
        <Radio value="range" label="These" />
      </RadioGroup>
      {!all && <Input size="small" value={range} placeholder="For example 1-3, 5" aria-label="Pages" onChange={(_event, data) => setRange(data.value)} />}
    </Field>
  )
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

const COLORS: { id: string; label: string; rgb: [number, number, number] }[] = [
  { id: 'gray', label: 'Grey', rgb: [0.5, 0.5, 0.5] },
  { id: 'red', label: 'Red', rgb: [0.85, 0.1, 0.1] },
  { id: 'blue', label: 'Blue', rgb: [0.1, 0.35, 0.8] },
  { id: 'black', label: 'Black', rgb: [0, 0, 0] }
]

const item = (text: string, position: TextPosition, size: number): PageText => ({ text, position, size, color: [0, 0, 0], opacity: 1, angle: 0, margin: 28 })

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
    <Field label={label}>
      <div className={styles.row}>
        {['Left', 'Centre', 'Right'].map((place, index) => (
          <Input key={place} size="small" placeholder={place} aria-label={`${label}, ${place.toLowerCase()}`} value={values[index]} onChange={(_event, data) => update(set(values, index, data.value))} />
        ))}
      </div>
    </Field>
  )

  return (
    <div className={styles.form}>
      {trio('Header', header, setHeader)}
      {trio('Footer', footer, setFooter)}
      <Text size={200} className={styles.muted}>
        {'{page}'} is the page number, {'{pages}'} the page count and {'{date}'} today&apos;s date.
      </Text>
      <Field label="Text size">
        <Select size="small" value={String(size)} onChange={(_event, data) => setSize(Number(data.value))}>
          {[8, 9, 10, 11, 12, 14].map((value) => (
            <option key={value} value={value}>
              {value} pt
            </option>
          ))}
        </Select>
      </Field>
      {scope.field}
      <Button appearance="primary" disabled={!any || busy || !!scope.error} icon={busy ? <Spinner size="tiny" /> : undefined} onClick={() => void apply()}>
        Add header and footer
      </Button>
    </div>
  )
}

function WatermarkForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const styles = useStyles()
  const [text, setText] = useState('DRAFT')
  const [size, setSize] = useState(72)
  const [opacity, setOpacity] = useState(0.25)
  const [angle, setAngle] = useState(45)
  const [color, setColor] = useState('gray')
  const [busy, setBusy] = useState(false)
  const scope = usePageScope(pageCount)

  const apply = async (): Promise<void> => {
    setBusy(true)
    await addTextToPages(tabId, 'Add watermark', {
      pages: scope.pages,
      items: [{ text, position: 'center', size, color: COLORS.find((c) => c.id === color)?.rgb ?? [0.5, 0.5, 0.5], opacity, angle, margin: 0 }]
    })
    setBusy(false)
  }

  return (
    <div className={styles.form}>
      <Field label="Text">
        <Input size="small" value={text} onChange={(_event, data) => setText(data.value)} />
      </Field>
      <div className={styles.two}>
        <Field label="Size">
          <Select size="small" value={String(size)} onChange={(_event, data) => setSize(Number(data.value))}>
            {[36, 48, 72, 96, 120].map((value) => (
              <option key={value} value={value}>
                {value} pt
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Opacity">
          <Select size="small" value={String(opacity)} onChange={(_event, data) => setOpacity(Number(data.value))}>
            {[0.1, 0.25, 0.5, 0.75, 1].map((value) => (
              <option key={value} value={value}>
                {Math.round(value * 100)}%
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Angle">
          <Select size="small" value={String(angle)} onChange={(_event, data) => setAngle(Number(data.value))}>
            <option value="45">Diagonal up</option>
            <option value="0">Straight</option>
            <option value="-45">Diagonal down</option>
          </Select>
        </Field>
        <Field label="Colour">
          <Select size="small" value={color} onChange={(_event, data) => setColor(data.value)}>
            {COLORS.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {scope.field}
      <Button appearance="primary" disabled={text.trim() === '' || busy || !!scope.error} icon={busy ? <Spinner size="tiny" /> : undefined} onClick={() => void apply()}>
        Add watermark
      </Button>
    </div>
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
    <div className={styles.form}>
      <div className={styles.two}>
        <Field label="Before the number">
          <Input size="small" value={prefix} onChange={(_event, data) => setPrefix(data.value)} />
        </Field>
        <Field label="After the number">
          <Input size="small" value={suffix} onChange={(_event, data) => setSuffix(data.value)} />
        </Field>
        <Field label="Start at" validationState={Number.isFinite(first) && first >= 0 ? 'none' : 'error'}>
          <Input size="small" value={start} onChange={(_event, data) => setStart(data.value.replace(/\D/g, ''))} />
        </Field>
        <Field label="Digits">
          <Select size="small" value={String(digits)} onChange={(_event, data) => setDigits(Number(data.value))}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Position">
        <Select size="small" value={position} onChange={(_event, data) => setPosition(data.value as TextPosition)}>
          {POSITIONS.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.label}
            </option>
          ))}
        </Select>
      </Field>
      {scope.field}
      <Button appearance="primary" disabled={!Number.isFinite(first) || busy || !!scope.error} icon={busy ? <Spinner size="tiny" /> : undefined} onClick={() => void apply()}>
        Add Bates numbers
      </Button>
    </div>
  )
}

const plural = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`

function CompressForm({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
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
    <div className={styles.form}>
      <Text size={200} className={styles.muted}>
        {info.name} is {formatBytes(info.fileSize)} on disk. The change applies to the open document and can be undone.
      </Text>
      <RadioGroup value={preset} onChange={(_event, data) => setPreset(data.value as PresetId)}>
        {PRESETS.map((choice) => (
          <div key={choice.id}>
            <Radio value={choice.id} label={choice.title} />
            <Text className={`${styles.muted} ${styles.presetText}`} size={200} block>
              {choice.description}
            </Text>
          </div>
        ))}
      </RadioGroup>
      <Checkbox checked={hidden} label="Also remove hidden information" onChange={(_event, data) => setHidden(data.checked === true)} />
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {result && (
        <MessageBar intent={report ? 'success' : 'info'}>
          <MessageBarBody>
            {report
              ? `Reduced from ${formatBytes(report.before)} to ${formatBytes(report.after)}${saved > 0 ? ` (${saved}% smaller)` : ''}. ${report.imagesSeen > 0 ? `${report.imagesChanged} of ${plural(report.imagesSeen, 'image')} recompressed. ` : ''}Save the file to keep it.`
              : 'This file is already as small as these settings can make it. Try a stronger setting.'}
          </MessageBarBody>
        </MessageBar>
      )}
      <Button appearance="primary" disabled={busy} icon={busy ? <Spinner size="tiny" /> : undefined} onClick={() => void run()}>
        Reduce file size
      </Button>
    </div>
  )
}

function StampForm({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const stamp = useStampChoice((s) => s.stamp)
  const setStamp = useStampChoice((s) => s.setStamp)
  const active = useWorkspace((s) => s.views[tabId]?.tool === 'stamp')
  return (
    <div className={styles.form}>
      <Text size={200} className={styles.muted}>
        Choose a stamp, then click the page where it goes.
      </Text>
      <div className={styles.stamps}>
        {STAMPS.map((name) => (
          <Button
            key={name}
            size="small"
            appearance={active && stamp === name ? 'primary' : 'subtle'}
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              setStamp(name)
              useWorkspace.getState().patchView(tabId, { panTool: false })
              enterMode(tabId, 'comment', 'stamp')
            }}
          >
            {name}
          </Button>
        ))}
      </div>
    </div>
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
