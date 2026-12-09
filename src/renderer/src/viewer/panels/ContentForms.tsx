import { useEffect, useState } from 'react'
import { Button, Input, makeStyles, Text, tokens, Tooltip } from '@fluentui/react-components'
import { Call20Regular, Chat20Regular, Delete20Regular, Document20Regular, Globe20Regular, Mail20Regular, Save20Regular } from '@fluentui/react-icons'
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
import { ColorSwatches, FormSection, NumberField, OpacityField, PropertyGrid, PropertyRow, Segmented } from '../../ui/index'
import { usePageScope } from './ToolForms'
import { AppliesTo, TaskForm } from './TaskForm'

const useStyles = makeStyles({
  // Inputs and selects have a width of their own; in a narrow panel they give way to the column.
  fill: { '& .fui-Input, & .fui-Select': { width: '100%', minWidth: 0 } },
  muted: { color: tokens.colorNeutralForeground3 },
  placing: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacingHorizontalS },
  file: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto auto', alignItems: 'center', gap: tokens.spacingHorizontalXXS },
  name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  fileText: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  pick: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', alignItems: 'center', gap: tokens.spacingHorizontalS }
})

type TargetKind = AddressKind | 'page'

/** The kinds of place a link or button can go to, in the order the track offers them. */
const TARGET_KINDS: { kind: TargetKind; label: string; icon: React.ReactElement }[] = [
  { kind: 'web', label: 'A web address', icon: <Globe20Regular /> },
  { kind: 'email', label: 'An email address', icon: <Mail20Regular /> },
  { kind: 'phone', label: 'A phone number', icon: <Call20Regular /> },
  { kind: 'sms', label: 'A text message', icon: <Chat20Regular /> },
  { kind: 'page', label: 'A page in this document', icon: <Document20Regular /> }
]

const ADDRESS_FIELDS: Record<AddressKind, { label: string; placeholder: string; hint: string; error: string }> = {
  web: { label: 'Web address', placeholder: 'https://example.com', hint: 'Opens in your default browser. Use an http or https address.', error: 'Enter a web address such as https://example.com.' },
  email: { label: 'Email address', placeholder: 'name@example.com', hint: 'Opens a new message in your email app. To add a subject, type ?subject=Hello after the address.', error: 'Enter an email address such as name@example.com.' },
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
    <PropertyGrid>
      <PropertyRow label="Destination type">
        <Segmented
          fill
          label="Destination type"
          items={TARGET_KINDS.map((choice) => ({
            label: choice.label,
            icon: choice.icon,
            pressed: kind === choice.kind,
            onClick: () => {
              setKind(choice.kind)
              setText('')
            }
          }))}
        />
      </PropertyRow>
      {address ? (
        <PropertyRow label={address.label} hint={address.hint}>
          <Input size="small" aria-label={address.label} value={text} placeholder={address.placeholder} onChange={(_event, data) => setText(data.value)} />
        </PropertyRow>
      ) : (
        <PropertyRow label={`Page (1 to ${pageCount})`}>
          <NumberField fill label="Page" value={page === '' ? null : Number(page)} min={1} max={pageCount} digits={0} step={1} onChange={(value) => setPage(String(value))} onClear={() => setPage('')} />
        </PropertyRow>
      )}
    </PropertyGrid>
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
  const [kind, setKind] = useState<'none' | LinkStyle['kind']>(existing?.kind ?? 'none')
  const [colour, setColour] = useState(existing ? `#${existing.color.toString(16).padStart(6, '0')}` : LINK_COLOURS[0])
  const field = (
    <PropertyGrid>
      <PropertyRow label="Appearance">
        <Segmented
          fill
          label="Appearance"
          items={[
            { label: 'No outline', text: 'Invisible', pressed: kind === 'none', onClick: () => setKind('none') },
            { label: 'Underline', text: 'Underline', pressed: kind === 'underline', onClick: () => setKind('underline') },
            { label: 'Box outline', text: 'Box', pressed: kind === 'box', onClick: () => setKind('box') }
          ]}
        />
      </PropertyRow>
      {kind !== 'none' && (
        <PropertyRow label="Color" stacked>
          <ColorSwatches colors={LINK_COLOURS} value={colour} onChange={setColour} label="Link color" itemLabel="Color" custom />
        </PropertyRow>
      )}
    </PropertyGrid>
  )
  return { field, value: kind === 'none' ? undefined : { kind, color: parseInt(colour.slice(1), 16) } }
}

/** The line under a placing form: what to do on the page, and a way out. */
function PlacingNote({ kind }: { kind: 'link' | 'button' }): React.JSX.Element | null {
  const styles = useStyles()
  const placing = usePlacement((s) => s.placing?.kind === kind)
  if (!placing) return null
  return (
    <FormSection last>
      <div className={styles.placing}>
        <Text className={styles.muted} size={200}>
          {kind === 'link' ? 'Drag a rectangle on the page.' : 'Drag a rectangle, or click, on the page.'} Press Esc to cancel.
        </Text>
        <Button size="small" appearance="subtle" onClick={stopPlacement}>
          Cancel
        </Button>
      </div>
    </FormSection>
  )
}

export function LinkForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const target = useTarget(pageCount)
  const appearance = useLinkStyle()
  const [error, setError] = useState<string | null>(null)
  return (
    <TaskForm
      applyLabel="Add link"
      summary="Next, drag a rectangle on the page to place the link."
      disabled={typeof target.resolve() === 'string'}
      disabledReason={typeof target.resolve() === 'string' ? (target.resolve() as string) : undefined}
      onApply={() => {
        const resolved = target.resolve()
        if (typeof resolved === 'string') return setError(resolved)
        setError(null)
        startPlacement({ tabId, kind: 'link', style: appearance.value, ...resolved })
      }}
      notices={[error ? { intent: 'danger', text: error } : null]}
    >
      <AppliesTo tabId={tabId} />
      <FormSection title="Destination">{target.field}</FormSection>
      <FormSection title="Appearance" last>
        {appearance.field}
      </FormSection>
      <PlacingNote kind="link" />
    </TaskForm>
  )
}

export function ButtonForm({ tabId, pageCount }: { tabId: string; pageCount: number }): React.JSX.Element {
  const styles = useStyles()
  const target = useTarget(pageCount)
  const [caption, setCaption] = useState('Click here')
  const [error, setError] = useState<string | null>(null)
  return (
    <TaskForm
      applyLabel="Add button"
      summary="Next, drag a rectangle, or click, on the page to place the button."
      disabled={caption.trim() === '' || typeof target.resolve() === 'string'}
      disabledReason={caption.trim() === '' ? 'Enter a caption for the button.' : typeof target.resolve() === 'string' ? (target.resolve() as string) : undefined}
      onApply={() => {
        const resolved = target.resolve()
        if (typeof resolved === 'string') return setError(resolved)
        if (caption.trim() === '') return setError('Enter a caption for the button.')
        setError(null)
        startPlacement({ tabId, kind: 'button', caption: caption.trim(), ...resolved })
      }}
      notices={[error ? { intent: 'danger', text: error } : null]}
    >
      <AppliesTo tabId={tabId} />
      <FormSection title="Caption">
        <Input size="small" className={styles.fill} aria-label="Caption" value={caption} onChange={(_event, data) => setCaption(data.value)} />
      </FormSection>
      <FormSection title="Destination" last>
        {target.field}
      </FormSection>
      <PlacingNote kind="button" />
    </TaskForm>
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
      setError(`Folio couldn’t read ${files[0].name}. Choose a PNG or JPEG image and try again.${problem instanceof Error && problem.message ? ` (${problem.message})` : ''}`)
    }
  }

  const apply = async (): Promise<void> => {
    if (source === 'picture' && !picture) return setError('Choose an image first.')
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
    <TaskForm
      applyLabel="Add background"
      onApply={() => void apply()}
      disabled={!!scope.error || (source === 'picture' && !picture)}
      busy={busy}
      summary={scope.pages ? `Adds to ${scope.pages.length} ${scope.pages.length === 1 ? 'page' : 'pages'}` : `Adds to all ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`}
      disabledReason={source === 'picture' && !picture ? 'Choose an image first.' : (scope.error ?? undefined)}
      notices={[error ? { intent: 'danger', text: error } : null]}
    >
      <AppliesTo tabId={tabId} />
      <FormSection title="Fill">
        <PropertyGrid>
          <PropertyRow label="Fill with">
            <Segmented
              fill
              label="Fill with"
              items={[
                { label: 'A color', text: 'A color', pressed: source === 'colour', onClick: () => setSource('colour') },
                { label: 'An image', text: 'An image', pressed: source === 'picture', onClick: () => setSource('picture') }
              ]}
            />
          </PropertyRow>
          {source === 'colour' ? (
            <PropertyRow label="Color" stacked>
              <ColorSwatches colors={BACKGROUND_COLOURS} value={colour} onChange={setColour} label="Background color" itemLabel="Color" custom />
            </PropertyRow>
          ) : (
            <PropertyRow label="Image" stacked>
              <div className={styles.pick}>
                <Text className={styles.name} size={200} title={picture?.name}>
                  {picture ? picture.name : 'No image chosen'}
                </Text>
                <Button size="small" onClick={() => void choose()}>
                  Choose…
                </Button>
              </div>
            </PropertyRow>
          )}
          <PropertyRow label="Opacity">
            <OpacityField value={opacity} onChange={setOpacity} />
          </PropertyRow>
        </PropertyGrid>
      </FormSection>
      <FormSection title="Pages" last>
        {scope.field}
      </FormSection>
    </TaskForm>
  )
}

export function AttachForm({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const engineId = useWorkspace((s) => s.documents[tabId]?.engineId)
  const items = useAttachments((s) => s.items[tabId]) ?? []
  const [busy, setBusy] = useState(false)
  useEffect(() => void refreshAttachments(tabId), [tabId, engineId])

  return (
    <TaskForm
      applyLabel="Attach files…"
      summary="Adds files to this document."
      busy={busy}
      onApply={async () => {
        const { files, tooLarge } = await window.api.chooseAttachments()
        if (tooLarge.length > 0) {
          useWorkspace.getState().notify('warning', tooLarge.length === 1 ? `“${tooLarge[0]}” is over 50 MB, so it wasn’t attached.` : `${tooLarge.length} files are over 50 MB, so they weren’t attached.`)
        }
        if (files.length === 0) return
        setBusy(true)
        await attachFiles(tabId, files)
        setBusy(false)
      }}
    >
      <AppliesTo tabId={tabId} />
      <FormSection title="Attached files" last>
        {items.length === 0 ? (
          <Text className={styles.muted} size={200}>
            No files attached yet. Choose Attach files to add some.
          </Text>
        ) : (
          items.map((item, index) => (
            <div key={`${item.name}:${index}`} className={styles.file}>
              <div className={styles.fileText}>
                <Text className={styles.name} size={300} title={item.name}>
                  {item.name}
                </Text>
                <Text className={styles.muted} size={200}>
                  {formatBytes(item.size)}
                </Text>
              </div>
              <Tooltip content={`Save a copy of ${item.name}`} relationship="label">
                <Button size="small" appearance="subtle" icon={<Save20Regular />} aria-label={`Save a copy of ${item.name}`} onClick={() => void saveAttachment(tabId, index, item.name)} />
              </Tooltip>
              <Tooltip content={`Remove ${item.name} from this document`} relationship="label">
                <Button size="small" appearance="subtle" icon={<Delete20Regular />} aria-label={`Remove ${item.name} from this document`} disabled={busy} onClick={() => void removeAttachment(tabId, index)} />
              </Tooltip>
            </div>
          ))
        )}
      </FormSection>
    </TaskForm>
  )
}
