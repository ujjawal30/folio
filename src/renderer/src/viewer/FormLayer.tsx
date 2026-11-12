import { useEffect, useState } from 'react'
import { useFormAuthor } from '../store/formauthor'
import { makeStyles, mergeClasses, Menu, MenuDivider, MenuItem, MenuList, MenuPopover, Text } from '@fluentui/react-components'
import {
  isWidgetChecked,
  PdfAnnotationSubtype,
  PDF_FORM_FIELD_FLAG,
  PDF_FORM_FIELD_TYPE,
  type FormFieldValue
} from '@embedpdf/models'
import type { PdfWidgetAnnoObject } from '../engine/types'
import { deleteAnnotation, setFormValue } from '../store/edits'
import { useImageEdit } from '../store/imageedit'
import { addSignaturePicture, removeSignaturePicture } from '../store/fillsign'
import { getEngine } from '../engine/pdfiumEngine'
import { useMarkup } from '../store/markup'
import { useWorkspace } from '../store/workspace'
import { showSignatureDetails, useSignatures as useSignatureChecks } from '../store/signing'
import { rect, stampAnnotation } from './annotationFactory'
import { SignatureOverlay, sameField, verdictOf, type SignatureVerdict } from './SignatureOverlay'
import { pointMenu, useBlockPageScroll } from './pointMenu'
import { signaturesOf, useSignatures, type SavedSignature } from './signatures'

const FIELD_BACKGROUND = '#dbe9fa'
const FIELD_BORDER = '#8fb3e3'

const useStyles = makeStyles({
  field: {
    position: 'absolute',
    boxSizing: 'border-box',
    margin: 0,
    padding: '0 3px',
    color: '#000000',
    fontFamily: 'Arial, "Segoe UI", sans-serif',
    border: `1px solid ${FIELD_BORDER}`,
    borderRadius: '2px',
    backgroundColor: FIELD_BACKGROUND,
    outline: 'none',
    ':focus': { backgroundColor: '#ffffff', border: '1px solid #0f6cbd', boxShadow: '0 0 0 2px rgba(15, 108, 189, 0.35)' }
  },
  plain: { backgroundColor: '#ffffff', border: '1px solid transparent' },
  // Check boxes and radio buttons keep the page's own drawing and only add a hit area.
  toggle: {
    cursor: 'pointer',
    backgroundColor: 'rgba(143, 179, 227, 0.28)',
    ':hover': { backgroundColor: 'rgba(143, 179, 227, 0.5)' }
  },
  toggleBare: { backgroundColor: 'transparent', border: '1px solid transparent' },
  multiline: { padding: '2px 3px', resize: 'none', lineHeight: 1.15 },
  // A required field that is still empty, in the preview.
  required: { border: '2px solid #d13438' },
  invalid: { border: '2px solid #d13438', backgroundColor: '#fdf3f4' },
  press: { cursor: 'pointer', border: 'none', padding: 0, backgroundColor: 'transparent', ':hover': { backgroundColor: 'rgba(0, 0, 0, 0.06)' }, ':active': { backgroundColor: 'rgba(0, 0, 0, 0.16)' } }
})

interface FormLayerProps {
  tabId: string
  page: number
  /** CSS pixels per PDF point. */
  scale: number
}

/** Fillable form fields as real inputs placed over the page. */
export function FormLayer({ tabId, page, scale }: FormLayerProps): React.JSX.Element | null {
  const styles = useStyles()
  const widgets = useMarkup((s) => s.docs[tabId]?.pages[page]?.widgets)
  const highlight = useWorkspace((s) => s.views[tabId]?.highlightFields ?? true)
  const preview = useFormAuthor((s) => s.preview && s.previewMark?.tabId === tabId)
  if (!widgets || widgets.length === 0) return null

  return (
    <>
      {widgets.map((widget) => (
        <Widget key={`${widget.id}:${widget.field.value}`} tabId={tabId} page={page} widget={widget} scale={scale} highlight={highlight} preview={preview} classes={styles} />
      ))}
    </>
  )
}

interface WidgetProps {
  tabId: string
  page: number
  widget: PdfWidgetAnnoObject
  scale: number
  highlight: boolean
  /** Shown as a filler would see it while a form is being prepared. */
  preview: boolean
  classes: ReturnType<typeof useStyles>
}

function Widget({ tabId, page, widget, scale, highlight, preview, classes }: WidgetProps): React.JSX.Element | null {
  const { field } = widget
  const hidden = widget.flags?.includes('hidden') || widget.flags?.includes('noView') || widget.flags?.includes('invisible')
  if (hidden) return null

  const readOnly = (field.flag & PDF_FORM_FIELD_FLAG.READONLY) !== 0
  const box: React.CSSProperties = {
    left: widget.rect.origin.x * scale,
    top: widget.rect.origin.y * scale,
    width: widget.rect.size.width * scale,
    height: widget.rect.size.height * scale
  }
  const fontPx = widget.fontSize > 0 ? widget.fontSize * scale : Math.min(14 * scale, widget.rect.size.height * scale * 0.7)
  // A required field that is still empty, in the preview.
  const empty =
    field.type === PDF_FORM_FIELD_TYPE.TEXTFIELD
      ? !field.value
      : field.type === PDF_FORM_FIELD_TYPE.CHECKBOX
        ? !isWidgetChecked(widget)
        : field.type === PDF_FORM_FIELD_TYPE.COMBOBOX || field.type === PDF_FORM_FIELD_TYPE.LISTBOX
          ? !('options' in field && field.options.some((option) => option.isSelected))
          : false
  const required = preview && empty && (field.flag & PDF_FORM_FIELD_FLAG.REQUIRED) !== 0
  const common = mergeClasses(classes.field, !highlight && classes.plain, required && classes.required)

  switch (field.type) {
    case PDF_FORM_FIELD_TYPE.TEXTFIELD:
      return (
        <TextWidget
          tabId={tabId}
          page={page}
          widget={widget}
          box={box}
          fontPx={fontPx}
          readOnly={readOnly}
          invalidClass={classes.invalid}
          className={mergeClasses(common, (field.flag & PDF_FORM_FIELD_FLAG.TEXT_MULTIPLINE) !== 0 && classes.multiline)}
        />
      )

    case PDF_FORM_FIELD_TYPE.CHECKBOX:
    case PDF_FORM_FIELD_TYPE.RADIOBUTTON: {
      const checked = isWidgetChecked(widget)
      const toggle = (): void => {
        if (readOnly) return
        const isRadio = field.type === PDF_FORM_FIELD_TYPE.RADIOBUTTON
        if (isRadio && checked) return
        void setFormValue(tabId, page, widget, { kind: 'checked', checked: !checked }, { kind: 'checked', checked })
      }
      return (
        <div
          role={field.type === PDF_FORM_FIELD_TYPE.RADIOBUTTON ? 'radio' : 'checkbox'}
          aria-checked={checked}
          aria-label={field.alternateName || field.name}
          tabIndex={readOnly ? -1 : 0}
          className={mergeClasses(classes.field, classes.toggle, !highlight && classes.toggleBare, required && classes.required)}
          style={box}
          onClick={toggle}
          onKeyDown={(event) => {
            if (event.key === ' ' || event.key === 'Enter') {
              event.preventDefault()
              toggle()
            }
          }}
        />
      )
    }

    case PDF_FORM_FIELD_TYPE.COMBOBOX:
    case PDF_FORM_FIELD_TYPE.LISTBOX: {
      const options = 'options' in field ? field.options : []
      const selected = options.findIndex((option) => option.isSelected)
      const isList = field.type === PDF_FORM_FIELD_TYPE.LISTBOX
      return (
        <select
          aria-label={field.alternateName || field.name}
          className={common}
          style={{ ...box, fontSize: fontPx }}
          disabled={readOnly}
          size={isList ? Math.max(2, Math.floor(widget.rect.size.height / Math.max(10, widget.fontSize || 12))) : undefined}
          value={selected >= 0 ? String(selected) : ''}
          onChange={(event) => {
            const index = Number(event.target.value)
            const previous: FormFieldValue = { kind: 'selection', index: selected, isSelected: true }
            void setFormValue(tabId, page, widget, { kind: 'selection', index, isSelected: true }, previous)
          }}
        >
          {selected < 0 && <option value="" />}
          {options.map((option, index) => (
            <option key={index} value={index}>
              {option.label}
            </option>
          ))}
        </select>
      )
    }

    case PDF_FORM_FIELD_TYPE.PUSHBUTTON:
      return preview ? <PreviewButton widget={widget} box={box} classes={classes} /> : null

    case PDF_FORM_FIELD_TYPE.SIGNATURE:
      return <SignatureWidget tabId={tabId} page={page} widget={widget} box={box} highlight={highlight} className={mergeClasses(classes.field, classes.toggle)} />

    default:
      return null
  }
}

/** What was typed as a date: month/day/year, year-month-day or words ("Jan 5, 2025"); null when it is not one. */
function parseDate(text: string): Date | null {
  const t = text.trim()
  let year: number
  let month: number
  let day: number
  let match = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{2}|\d{4})$/.exec(t)
  if (match) {
    month = Number(match[1])
    day = Number(match[2])
    year = Number(match[3])
    if (match[3].length === 2) year += year < 50 ? 2000 : 1900
  } else if ((match = /^(\d{4})[/.\- ](\d{1,2})[/.\- ](\d{1,2})$/.exec(t))) {
    year = Number(match[1])
    month = Number(match[2])
    day = Number(match[3])
  } else {
    const parsed = new Date(/\d{4}/.test(t) ? t : '')
    if (Number.isNaN(parsed.getTime())) return null
    return parsed
  }
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

/** A date in a format such as mm/dd/yyyy, dd.mm.yy or m/d/yyyy. */
function formatDate(date: Date, format: string): string {
  const pad = (n: number, width: number): string => String(n).padStart(width, '0')
  return format.replace(/yyyy|yy|mm|m|dd|d/g, (token) => {
    switch (token) {
      case 'yyyy':
        return String(date.getFullYear())
      case 'yy':
        return pad(date.getFullYear() % 100, 2)
      case 'mm':
        return pad(date.getMonth() + 1, 2)
      case 'm':
        return String(date.getMonth() + 1)
      case 'dd':
        return pad(date.getDate(), 2)
      default:
        return String(date.getDate())
    }
  })
}

interface PreviewButtonProps {
  widget: PdfWidgetAnnoObject
  box: React.CSSProperties
  classes: ReturnType<typeof useStyles>
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }

/** A push button in the preview: it can be pressed, and an image field (a button without a caption) takes a picture when clicked. */
function PreviewButton({ widget, box, classes }: PreviewButtonProps): React.JSX.Element {
  const url = useFormAuthor((s) => s.previewImages[widget.id])
  const isImage = widget.field.alternateName === 'Click to choose an image'
  const choose = async (): Promise<void> => {
    if (!isImage) return
    const files = await window.api.openImagesDialog()
    if (files.length === 0) return
    const extension = files[0].name.split('.').pop()?.toLowerCase() ?? ''
    const next = URL.createObjectURL(new Blob([files[0].data.slice().buffer], { type: MIME[extension] ?? 'image/png' }))
    const { previewImages } = useFormAuthor.getState()
    if (previewImages[widget.id]) URL.revokeObjectURL(previewImages[widget.id])
    useFormAuthor.setState({ previewImages: { ...previewImages, [widget.id]: next } })
  }
  return (
    <button
      type="button"
      className={classes.press}
      style={{ ...box, position: 'absolute', backgroundColor: url ? '#ffffff' : undefined }}
      aria-label={widget.field.alternateName || widget.field.name}
      title={isImage ? 'Click to choose an image' : undefined}
      onClick={() => void choose()}
    >
      {url && <img src={url} alt="" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'contain' }} />}
    </button>
  )
}

interface TextWidgetProps {
  tabId: string
  page: number
  widget: PdfWidgetAnnoObject
  box: React.CSSProperties
  fontPx: number
  readOnly: boolean
  className: string
  invalidClass: string
}

function TextWidget({ tabId, page, widget, box, fontPx, readOnly, className, invalidClass }: TextWidgetProps): React.JSX.Element {
  const { field } = widget
  const original = field.value ?? ''
  const [text, setText] = useState(original)
  const multiline = (field.flag & PDF_FORM_FIELD_FLAG.TEXT_MULTIPLINE) !== 0
  const password = (field.flag & PDF_FORM_FIELD_FLAG.TEXT_PASSWORD) !== 0
  const maxLength = 'maxLen' in field && field.maxLen && field.maxLen > 0 ? field.maxLen : undefined

  // A date field (made by Prepare a form, or carrying a "Date (mm/dd/yyyy)" tooltip) shows what is typed in its format and refuses what is not a date.
  const dateFormat = /^Date \(([a-zA-Z/.\- ]+)\)$/.exec(field.alternateName ?? '')?.[1]
  const [invalid, setInvalid] = useState(false)

  const commit = (): void => {
    let value = text
    if (dateFormat && text.trim() !== '') {
      const date = parseDate(text)
      if (!date) {
        setInvalid(true)
        return
      }
      value = formatDate(date, dateFormat)
      setText(value)
    }
    setInvalid(false)
    if (value === original) return
    void setFormValue(tabId, page, widget, { kind: 'text', text: value }, { kind: 'text', text: original })
  }

  const props = {
    'aria-label': field.alternateName || field.name,
    'aria-invalid': invalid || undefined,
    title: invalid ? `Enter a date as ${dateFormat}` : undefined,
    className: invalid ? `${className} ${invalidClass}` : className,
    style: { ...box, fontSize: fontPx, color: widget.fontColor || '#000000' },
    value: text,
    readOnly,
    maxLength,
    spellCheck: false,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(event.target.value),
    onBlur: commit
  }

  return multiline ? (
    <textarea {...props} onKeyDown={(event) => event.stopPropagation()} />
  ) : (
    <input
      {...props}
      type={password ? 'password' : 'text'}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter') (event.target as HTMLElement).blur()
      }}
    />
  )
}

interface SignatureWidgetProps {
  tabId: string
  page: number
  widget: PdfWidgetAnnoObject
  box: React.CSSProperties
  className: string
  highlight: boolean
}

/**
 * A signature field takes one of the user's saved signatures as a picture (not a certified digital signature). An empty
 * field signs with the signature chosen in the E-Sign panel, or asks which when several are saved; a field that already holds a
 * signature offers to replace or clear it instead of putting another on top.
 */
function SignatureWidget({ tabId, page, widget, box, className, highlight }: SignatureWidgetProps): React.JSX.Element {
  const signatures = useSignatures((s) => s.signatures)
  const chosen = useSignatures((s) => s.chosen)
  const openDialog = useSignatures((s) => s.openDialog)
  const annotations = useMarkup((s) => s.docs[tabId]?.pages[page]?.annotations)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const engineId = useWorkspace((s) => s.documents[tabId]?.engineId)
  const [pictures, setPictures] = useState<{ x: number; y: number; width: number; height: number }[]>([])
  useBlockPageScroll(!!menu)
  const mine = signaturesOf(signatures, chosen, 'signature')
  // A field that holds a digital signature (not a saved picture) is never signed over: a click shows the signature's details, as in Acrobat.
  // (The name is only a fallback: in a protected file the names in the unopened bytes are scrambled, the object numbers are not.)
  const report = useSignatureChecks((s) => (s.reports[tabId] ?? []).find((candidate) => sameField(candidate, widget.field)))
  const look = useSignatureChecks((s) => (s.looks[tabId] ?? []).find((candidate) => sameField(candidate, widget.field)))
  // The file's drawing of a turned page is turned too; the redrawn box is not, so those pages keep the file's own drawing.
  const turned = useWorkspace((s) => s.documents[tabId]?.rotated?.[page] === true)
  const digital = report !== undefined
  // Acrobat redraws the mark in the field for what it finds. A signature that is intact but whose signer is not trusted keeps the file's own "?".
  const verdict: SignatureVerdict | null = report ? verdictOf(report) : null

  // The pictures on the page, to tell whether the box already holds a signature (a new one is a picture; older ones were stamps).
  useEffect(() => {
    if (engineId === undefined) return
    let current = true
    getEngine().getPageImages(engineId, page).then(
      (found) => current && setPictures(found.filter((item) => !item.shape)),
      () => current && setPictures([])
    )
    return () => {
      current = false
    }
  }, [engineId, page])

  // A signature already in the box: a picture or stamp whose middle lies inside it.
  const area = widget.rect
  const within = (x: number, y: number): boolean => x >= area.origin.x && x <= area.origin.x + area.size.width && y >= area.origin.y && y <= area.origin.y + area.size.height
  const stamp = (annotations ?? []).find((annotation) => annotation.type === PdfAnnotationSubtype.STAMP && within(annotation.rect.origin.x + annotation.rect.size.width / 2, annotation.rect.origin.y + annotation.rect.size.height / 2))
  const picture = pictures.find((found) => within(found.x + found.width / 2, found.y + found.height / 2))
  const signed = stamp ?? picture

  const place = async (signature: SavedSignature): Promise<void> => {
    const ratio = signature.width / signature.height
    const height = Math.min(area.size.height - 2, (area.size.width - 2) / ratio)
    const width = height * ratio
    await addSignaturePicture(tabId, page, { x: area.origin.x + (area.size.width - width) / 2, y: area.origin.y + (area.size.height - height) / 2, width, height }, signature.dataUrl)
    // It is fixed in its field, so there is nothing to select afterwards.
    useImageEdit.setState({ pending: null })
  }
  const clear = async (): Promise<boolean> => {
    if (stamp) {
      await deleteAnnotation(tabId, page, stamp)
      return true
    }
    return picture ? removeSignaturePicture(tabId, page, picture) : true
  }
  const replace = async (signature: SavedSignature): Promise<void> => {
    if (await clear()) await place(signature)
  }

  const activate = (x: number, y: number): void => {
    if (digital) {
      showSignatureDetails(tabId)
      return
    }
    // A signature in its field stays where it is: a click offers to replace or clear it.
    if (signed) {
      setMenu({ x, y })
      return
    }
    if (mine.length === 0) openDialog(true, 'signature')
    else if (mine.length === 1) void place(mine[0])
    else setMenu({ x, y })
  }
  const choose = (signature: SavedSignature): void => {
    setMenu(null)
    void (signed ? replace(signature) : place(signature))
  }

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        aria-label={digital ? 'Digitally signed. Show the signature details' : signed ? 'Signed. Replace or clear the signature' : 'Sign here'}
        title={digital ? 'Digitally signed. Click to see who signed and whether the signature is valid' : signed ? 'Signed. Click to replace or clear the signature' : 'Click to sign'}
        className={className}
        style={box}
        onClick={(event) => activate(event.clientX, event.clientY)}
        onContextMenu={(event) => {
          if (!signed || digital) return
          event.preventDefault()
          setMenu({ x: event.clientX, y: event.clientY })
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            const bounds = event.currentTarget.getBoundingClientRect()
            activate(bounds.left + bounds.width / 2, bounds.bottom)
          }
        }}
      >
        {look && verdict && !turned && <SignatureOverlay look={look} verdict={verdict} highlight={highlight} />}
      </div>
      {menu && (
        <Menu
          open
          onOpenChange={(_event, data) => {
            if (!data.open) setMenu(null)
          }}
          positioning={pointMenu(menu.x, menu.y)}
        >
          <MenuPopover>
            <MenuList>
              <Text style={{ display: 'block', padding: '4px 12px' }} size={200}>
                {signed ? 'Replace with' : 'Sign with'}
              </Text>
              {mine.map((signature) => (
                <MenuItem key={signature.id} onClick={() => choose(signature)}>
                  <img src={signature.dataUrl} alt="Saved signature" style={{ display: 'block', height: 28, maxWidth: 160, objectFit: 'contain', background: '#ffffff', padding: 2, borderRadius: 2 }} />
                </MenuItem>
              ))}
              <MenuItem
                onClick={() => {
                  setMenu(null)
                  openDialog(true, 'signature')
                }}
              >
                Add a new signature…
              </MenuItem>
              {signed && (
                <>
                  <MenuDivider />
                  <MenuItem
                    onClick={() => {
                      setMenu(null)
                      void clear()
                    }}
                  >
                    Clear signature
                  </MenuItem>
                </>
              )}
            </MenuList>
          </MenuPopover>
        </Menu>
      )}
    </>
  )
}
