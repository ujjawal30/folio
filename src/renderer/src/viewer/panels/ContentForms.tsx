import { useEffect, useState } from 'react'
import { Button, Field, Input, makeStyles, mergeClasses, Select, Text, tokens, Tooltip } from '@fluentui/react-components'
import { Delete20Regular, Save20Regular } from '@fluentui/react-icons'
import {
  applyBackground,
  attachFiles,
  refreshAttachments,
  removeAttachment,
  saveAttachment,
  startPlacement,
  stopPlacement,
  useAttachments,
  linkAddress,
  usePlacement,
  type AddressKind
} from '../../store/content'
import type { LinkStyle } from '../../engine/types'
import { preparePicture } from '../../store/imageedit'
import { useWorkspace } from '../../store/workspace'
import { formatBytes } from '../../shell/DocumentProperties'
import { usePageScope } from './ToolForms'

const useStyles = makeStyles({
  form: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalM} ${tokens.spacingHorizontalXXL}` },
  two: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: tokens.spacingHorizontalS },
  muted: { color: tokens.colorNeutralForeground3 },
  swatches: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  swatch: { width: '22px', height: '22px', padding: 0, border: `1px solid ${tokens.colorNeutralStroke1}`, borderRadius: tokens.borderRadiusSmall, cursor: 'pointer' },
  swatchActive: { outline: `2px solid ${tokens.colorBrandStroke1}`, outlineOffset: '1px' },
  custom: { width: '28px', height: '26px', padding: 0, border: `1px solid ${tokens.colorNeutralStroke1}`, borderRadius: tokens.borderRadiusSmall, backgroundColor: 'transparent', cursor: 'pointer' },
  file: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto', alignItems: 'center', gap: tokens.spacingHorizontalXXS },
  name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
})

type TargetKind = AddressKind | 'page'

const ADDRESS_FIELDS: Record<AddressKind, { label: string; placeholder: string; hint: string; error: string }> = {
  web: { label: 'Web address', placeholder: 'https://example.com', hint: 'Opens in your browser (http and https).', error: 'Enter a web address such as https://example.com.' },
  email: { label: 'Email address', placeholder: 'name@example.com', hint: 'Starts a new message. Add ?subject=Hello after the address for a subject.', error: 'Enter an email address such as name@example.com.' },
  phone: { label: 'Phone number', placeholder: '+1 555 123 4567', hint: 'Starts a call in the phone app on this computer, if there is one.', error: 'Enter a phone number of 5 to 18 digits, such as +1 555 123 4567.' },
  sms: { label: 'Mobile number', placeholder: '+1 555 123 4567', hint: 'Starts a text message, if this computer has an app for it.', error: 'Enter a mobile number of 5 to 18 digits, such as +1 555 123 4567.' }
}

/** The kind, text and page a link's details start the target picker with. */
function startingTarget(existing: { url?: string; targetPage?: number }): { kind: TargetKind; text: string; page: string } {
  const url = existing.url ?? ''
  if (/^mailto:/i.test(url)) return { kind: 'email', text: url.replace(/^mailto:/i, ''), page: '1' }
  if (/^tel:/i.test(url)) return { kind: 'phone', text: url.replace(/^tel:/i, ''), page: '1' }
  if (/^sms:/i.test(url)) return { kind: 'sms', text: url.replace(/^sms:/i, ''), page: '1' }
  if (url !== '') return { kind: 'web', text: url, page: '1' }
  return { kind: 'page', text: '', page: String((existing.targetPage ?? 0) + 1) }
}

/** Where a link or button goes: a web address, an email address, a phone or mobile number, or a page of this document. */
export function useTarget(pageCount: number, existing?: { url?: string; targetPage?: number }): { field: React.JSX.Element; resolve(): { url?: string; targetPage?: number } | string } {
  // Starting from a link that exists: its kind and what was typed for it.
  const start = existing ? startingTarget(existing) : null
  const [kind, setKind] = useState<TargetKind>(start?.kind ?? 'web')
  const [text, setText] = useState(start?.text ?? '')
  const [page, setPage] = useState(start?.page ?? '1')
  const address = kind === 'page' ? null : ADDRESS_FIELDS[kind]
  const field = (
    <>
      <Field label="Goes to">
        <Select
          size="small"
          value={kind}
          onChange={(_event, data) => {
            setKind(data.value as TargetKind)
            setText('')
          }}
        >
          <option value="web">A web address</option>
          <option value="email">An email address</option>
          <option value="phone">A phone number</option>
          <option value="sms">A text message (mobile)</option>
          <option value="page">A page in this document</option>
        </Select>
      </Field>
      {address ? (
        <Field label={address.label} hint={address.hint}>
          <Input size="small" value={text} placeholder={address.placeholder} onChange={(_event, data) => setText(data.value)} />
        </Field>
      ) : (
        <Field label={`Page (1 to ${pageCount})`}>
          <Input size="small" type="number" min={1} max={pageCount} value={page} onChange={(_event, data) => setPage(data.value)} />
        </Field>
      )}
    </>
  )
  const resolve = (): { url?: string; targetPage?: number } | string => {
    if (kind !== 'page') {
      const url = linkAddress(kind, text)
      return url ? { url } : ADDRESS_FIELDS[kind].error
    }
    const number = Number(page)
    return Number.isInteger(number) && number >= 1 && number <= pageCount ? { targetPage: number - 1 } : `Enter a page from 1 to ${pageCount}.`
  }
  return { field, resolve }
}

const LINK_COLOURS = ['#0563C1', '#E81123', '#107C10', '#8764B8', '#FF8C00', '#000000']

/** How a link shows: invisible, underlined or boxed, and in what colour. */
export function useLinkStyle(existing?: LinkStyle): { field: React.JSX.Element; value: LinkStyle | undefined } {
  const styles = useStyles()
  const [kind, setKind] = useState<'none' | LinkStyle['kind']>(existing?.kind ?? 'none')
  const [colour, setColour] = useState(existing ? `#${existing.color.toString(16).padStart(6, '0')}` : LINK_COLOURS[0])
  const field = (
    <>
      <Field label="Appearance">
        <Select size="small" value={kind} onChange={(_event, data) => setKind(data.value as typeof kind)}>
          <option value="none">Invisible rectangle</option>
          <option value="underline">Underline</option>
          <option value="box">Box around it</option>
        </Select>
      </Field>
      {kind !== 'none' && (
        <Field label="Colour">
          <div className={styles.swatches} role="group" aria-label="Link colour">
            {LINK_COLOURS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Colour ${swatch}`}
                className={mergeClasses(styles.swatch, colour.toLowerCase() === swatch.toLowerCase() && styles.swatchActive)}
                style={{ backgroundColor: swatch }}
                onClick={() => setColour(swatch)}
              />
            ))}
            <input type="color" className={styles.custom} aria-label="Other colour" value={colour} onChange={(event) => setColour(event.target.value)} />
          </div>
        </Field>
      )}
    </>
  )
  return { field, value: kind === 'none' ? undefined : { kind, color: parseInt(colour.slice(1), 16) } }
}

/** The line under a placing form: what to do on the page, and a way out. */
function PlacingNote({ kind }: { kind: 'link' | 'button' }): React.JSX.Element | null {
  const styles = useStyles()
  const placing = usePlacement((s) => s.placing?.kind === kind)
  if (!placing) return null
  return (
    <div className={styles.two}>
      <Text className={styles.muted} size={200}>
        {kind === 'link' ? 'Drag a rectangle on the page.' : 'Drag a rectangle, or click, on the page.'} Esc cancels.
      </Text>
      <Button size="small" appearance="subtle" onClick={stopPlacement}>
        Cancel
      </Button>
    </div>
  )
}

export function LinkForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const styles = useStyles()
  const target = useTarget(pageCount)
  const appearance = useLinkStyle()
  const [error, setError] = useState<string | null>(null)
  return (
    <div className={styles.form}>
      {target.field}
      {appearance.field}
      {error && <Text style={{ color: tokens.colorPaletteRedForeground1 }} size={200}>{error}</Text>}
      <Button
        size="small"
        appearance="primary"
        onClick={() => {
          const resolved = target.resolve()
          if (typeof resolved === 'string') return setError(resolved)
          setError(null)
          startPlacement({ tabId, kind: 'link', style: appearance.value, ...resolved })
        }}
      >
        Draw the link on the page
      </Button>
      <PlacingNote kind="link" />
    </div>
  )
}

export function ButtonForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const styles = useStyles()
  const target = useTarget(pageCount)
  const [caption, setCaption] = useState('Click here')
  const [error, setError] = useState<string | null>(null)
  return (
    <div className={styles.form}>
      <Field label="Caption">
        <Input size="small" value={caption} onChange={(_event, data) => setCaption(data.value)} />
      </Field>
      {target.field}
      {error && <Text style={{ color: tokens.colorPaletteRedForeground1 }} size={200}>{error}</Text>}
      <Button
        size="small"
        appearance="primary"
        onClick={() => {
          const resolved = target.resolve()
          if (typeof resolved === 'string') return setError(resolved)
          if (caption.trim() === '') return setError('Give the button a caption.')
          setError(null)
          startPlacement({ tabId, kind: 'button', caption: caption.trim(), ...resolved })
        }}
      >
        Draw the button on the page
      </Button>
      <PlacingNote kind="button" />
    </div>
  )
}

const BACKGROUND_COLOURS = ['#FFFFFF', '#FFF4CE', '#E6F2FF', '#E8F5E9', '#F3E5F5', '#EEEEEE', '#1F1F1F']
const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255]

export function BackgroundForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const styles = useStyles()
  const [source, setSource] = useState<'colour' | 'picture'>('colour')
  const [colour, setColour] = useState('#FFF4CE')
  const [picture, setPicture] = useState<{ name: string; data: ArrayBuffer; format: 'png' | 'jpg' } | null>(null)
  const [opacity, setOpacity] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scope = usePageScope(pageCount)

  const choose = async (): Promise<void> => {
    const files = await window.api.openImagesDialog()
    if (files.length === 0) return
    try {
      const prepared = await preparePicture(files[0].data)
      setPicture({ name: files[0].name, data: prepared.data, format: prepared.format })
      setError(null)
    } catch (problem) {
      setError(`${files[0].name} could not be read. ${problem instanceof Error ? problem.message : ''}`)
    }
  }

  const apply = async (): Promise<void> => {
    if (source === 'picture' && !picture) return setError('Choose a picture first.')
    setBusy(true)
    await applyBackground(tabId, {
      color: source === 'colour' ? rgb(colour) : undefined,
      image: source === 'picture' && picture ? { data: picture.data.slice(0), format: picture.format } : undefined,
      opacity,
      pages: scope.pages
    })
    setBusy(false)
  }

  return (
    <div className={styles.form}>
      <Field label="Fill with">
        <Select size="small" value={source} onChange={(_event, data) => setSource(data.value as 'colour' | 'picture')}>
          <option value="colour">A colour</option>
          <option value="picture">A picture</option>
        </Select>
      </Field>
      {source === 'colour' ? (
        <div className={styles.swatches} role="group" aria-label="Background colour">
          {BACKGROUND_COLOURS.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Colour ${swatch}`}
              className={mergeClasses(styles.swatch, colour.toLowerCase() === swatch.toLowerCase() && styles.swatchActive)}
              style={{ backgroundColor: swatch }}
              onClick={() => setColour(swatch)}
            />
          ))}
          <input type="color" className={styles.custom} aria-label="Other colour" value={colour} onChange={(event) => setColour(event.target.value)} />
        </div>
      ) : (
        <div className={styles.two}>
          <Text className={styles.name} size={200} title={picture?.name}>
            {picture ? picture.name : 'No picture chosen'}
          </Text>
          <Button size="small" onClick={() => void choose()}>
            Choose…
          </Button>
        </div>
      )}
      <Field label="Opacity">
        <Select size="small" value={String(opacity)} onChange={(_event, data) => setOpacity(Number(data.value))}>
          {[0.1, 0.25, 0.5, 0.75, 1].map((value) => (
            <option key={value} value={value}>
              {Math.round(value * 100)}%
            </option>
          ))}
        </Select>
      </Field>
      {scope.field}
      {error && <Text style={{ color: tokens.colorPaletteRedForeground1 }} size={200}>{error}</Text>}
      <Button size="small" appearance="primary" disabled={busy || !!scope.error} onClick={() => void apply()}>
        Add background
      </Button>
    </div>
  )
}

export function AttachForm({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const engineId = useWorkspace((s) => s.documents[tabId]?.engineId)
  const items = useAttachments((s) => s.items[tabId]) ?? []
  const [busy, setBusy] = useState(false)
  useEffect(() => void refreshAttachments(tabId), [tabId, engineId])

  return (
    <div className={styles.form}>
      <Button
        size="small"
        appearance="primary"
        disabled={busy}
        onClick={async () => {
          const files = await window.api.chooseAttachments()
          if (files.length === 0) return
          setBusy(true)
          await attachFiles(tabId, files)
          setBusy(false)
        }}
      >
        Attach files…
      </Button>
      {items.length === 0 ? (
        <Text className={styles.muted} size={200}>
          No files are attached to this document.
        </Text>
      ) : (
        items.map((item, index) => (
          <div key={`${item.name}:${index}`} className={styles.file}>
            <Text className={styles.name} size={200} title={item.name}>
              {item.name} ({formatBytes(item.size)})
            </Text>
            <Tooltip content="Save a copy" relationship="label">
              <Button size="small" appearance="subtle" icon={<Save20Regular />} aria-label={`Save ${item.name}`} onClick={() => void saveAttachment(tabId, index, item.name)} />
            </Tooltip>
            <Tooltip content="Remove from the document" relationship="label">
              <Button size="small" appearance="subtle" icon={<Delete20Regular />} aria-label={`Remove ${item.name}`} disabled={busy} onClick={() => void removeAttachment(tabId, index)} />
            </Tooltip>
          </div>
        ))
      )}
    </div>
  )
}
