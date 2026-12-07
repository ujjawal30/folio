import { useEffect, useMemo, useState } from 'react'
import { Button, Checkbox, Input, makeStyles, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Select, Text, ToggleButton, tokens, Tooltip } from '@fluentui/react-components'
import {
  TextAlignCenter20Regular,
  TextAlignJustify20Regular,
  TextAlignLeft20Regular,
  TextAlignRight20Regular,
  TextBold20Regular,
  TextBulletListLtr20Regular,
  TextItalic20Regular,
  TextLineSpacing20Regular,
  TextNumberListLtr20Regular,
  TextSubscript20Regular,
  TextSuperscript20Regular,
  TextUnderline20Regular
} from '@fluentui/react-icons'
import { formatBlocks, useActiveSelection } from '../../store/objectedit'
import { docFromBlock, type RunStyle } from '../../store/richtext'
import { type Align, baseStyle, useActiveSession, useTextEdit } from '../../store/textedit'
import { currentEditor, listKindAtSelection, selectionStyle, setStyle, toggleList, watchEditor, type Mixed } from '../richEditor'
import { explainMatch, familyList, resolveFont, useFonts } from '../textFonts'
import { ColorSwatches } from '../../ui/index'

const SWATCHES = ['#000000', '#7A7574', '#E81123', '#E3008C', '#8764B8', '#0078D4', '#107C10', '#FFFFFF']
const SIZES = [6, 7, 8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72, 96]

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  row: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, flexWrap: 'wrap' },
  size: { width: '72px' },
  field: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, width: '116px' },
  fieldInput: { width: '64px' },
  muted: { color: tokens.colorNeutralForeground3 },
  gap: { flex: 1 }
})

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`

/** A number box that changes what it is for as you type (a half-typed number waits). */
function NumberBox({ value, onChange, label, min, max, step, disabled, className }: { value: number | null; onChange(value: number): void; label: string; min: number; max: number; step?: number; disabled?: boolean; className?: string }): React.JSX.Element {
  const [text, setText] = useState('')
  useEffect(() => setText(value === null ? '' : String(Math.round(value * 100) / 100)), [value])
  const commit = (raw: string): void => {
    const next = Number(raw)
    if (raw !== '' && Number.isFinite(next) && next >= min && next <= max) onChange(Math.round(next * 100) / 100)
  }
  return (
    <Input
      className={className}
      size="small"
      type="number"
      aria-label={label}
      disabled={disabled}
      min={min}
      max={max}
      step={step ?? 1}
      value={text}
      onChange={(_event, data) => {
        setText(data.value)
        commit(data.value)
      }}
    />
  )
}

/** What the Format text controls show and change: the text being typed in (its selection), or the text blocks selected as a whole. */
interface Target {
  style: { [K in keyof RunStyle]: Mixed<RunStyle[K]> }
  align: Align
  lineSpacing: number
  paragraphSpacing: number
  hscale: number
  list: 'bullet' | 'number' | 'none' | 'mixed'
  /** The font name the text has in the file, when all of it has the same one. */
  fileFont: string | null
  apply(patch: Partial<RunStyle>): void
  setAlign(align: Align): void
  setSpacing(patch: { lineSpacing?: number; paragraphSpacing?: number; hscale?: number }): void
  toggleList(kind: 'bullet' | 'number'): void
}

function useTarget(): Target | null {
  const typing = useActiveSession()
  const selection = useActiveSelection()
  const system = useFonts((s) => s.system)
  // The editor's selection and style change without React hearing of it, so it is listened to.
  const [version, tick] = useState(0)
  useEffect(() => watchEditor(() => tick((n) => n + 1)), [])
  const blocks = useMemo(() => (!typing && selection ? selection.blocks : []), [typing, selection])

  return useMemo((): Target | null => {
    if (typing) {
      const editor = currentEditor()
      const fallback = baseStyle(typing)
      const style = editor ? selectionStyle(editor.view.state, fallback) : { ...fallback }
      const update = useTextEdit.getState().update
      return {
        style,
        align: typing.align,
        lineSpacing: typing.lineSpacing,
        paragraphSpacing: typing.paragraphSpacing,
        hscale: typing.hscale,
        list: editor ? listKindAtSelection(editor.view.state) : 'none',
        fileFont: typing.isNew ? null : typing.block.fontName,
        apply: (patch) => {
          const live = currentEditor()
          if (live) setStyle(live.view, patch, live.fallback)
        },
        setAlign: (align) => update({ align }),
        setSpacing: (patch) => update(patch),
        toggleList: (kind) => {
          const live = currentEditor()
          if (live) toggleList(live.view, kind, live.fallback)
        }
      }
    }
    if (selection && blocks.length > 0) {
      const styles = blocks.flatMap((block) => docFromBlock(block, system).flatMap((paragraph) => paragraph.runs.map((run): RunStyle => run)))
      const pick = <K extends keyof RunStyle>(key: K): Mixed<RunStyle[K]> => (styles.length > 0 && styles.every((style) => style[key] === styles[0][key]) ? styles[0][key] : null)
      const lists = new Set(blocks.flatMap((block) => block.paragraphs.map((paragraph) => paragraph.list?.kind ?? 'none')))
      const change = (patch: Parameters<typeof formatBlocks>[3]): void => void formatBlocks(selection.tabId, selection.page, blocks, patch)
      return {
        style: { family: pick('family'), size: pick('size'), bold: pick('bold'), italic: pick('italic'), underline: pick('underline'), color: pick('color'), rise: pick('rise') },
        align: blocks[0].align,
        lineSpacing: Math.min(3, Math.max(0.8, Math.round((blocks[0].pitch / Math.max(blocks[0].size, 1)) * 100) / 100)),
        paragraphSpacing: 0,
        hscale: 1,
        list: lists.size === 1 ? ([...lists][0] as 'bullet' | 'number' | 'none') : 'mixed',
        fileFont: new Set(blocks.map((block) => block.fontName)).size === 1 ? blocks[0].fontName : null,
        apply: (patch) => {
          const { size, ...rest } = patch
          change({ ...rest, ...(size !== undefined ? { setSize: size } : {}) })
        },
        setAlign: (align) => change({ align }),
        setSpacing: (patch) => change(patch),
        toggleList: (kind) => change({ list: blocks.every((block) => block.paragraphs.every((paragraph) => paragraph.list?.kind === kind)) ? 'none' : kind, listStart: 1 })
      }
    }
    return null
    // The editor is read afresh whenever it says it changed (`version`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typing, selection, blocks, system, version])
}

/**
 * The Format text section of the Edit panel: font, size, colour, lists, alignment, bold, italic, underline, raised and lowered text,
 * and the spacing of lines, paragraphs and letters. With a caret or a selection in the text being typed in, the style controls change
 * that; with text blocks selected as a whole, they change all of each block.
 */
export function FormatText(): React.JSX.Element {
  const styles = useStyles()
  const typing = useActiveSession()
  const setScope = useTextEdit((s) => s.setScope)
  const system = useFonts((s) => s.system)
  const state = useFonts((s) => s.state)
  useEffect(() => useFonts.getState().load(), [])
  const target = useTarget()

  const { standard, installed } = familyList(system)
  const off = !target
  const s = target?.style
  const font = s && s.family !== null ? resolveFont({ family: s.family, bold: !!s.bold, italic: !!s.italic }, system) : null
  // Buttons keep the text focused, so the selection and caret stay put.
  const keep = (event: React.MouseEvent): void => event.preventDefault()

  const toggle = (label: string, icon: React.ReactElement, checked: boolean, onClick: () => void, disabled = false): React.JSX.Element => (
    <Tooltip content={label} relationship="label">
      <ToggleButton size="small" appearance="subtle" icon={icon} aria-label={label} checked={checked} disabled={off || disabled} onMouseDown={keep} onClick={onClick} />
    </Tooltip>
  )
  const alignIcon = target?.align === 'center' ? <TextAlignCenter20Regular /> : target?.align === 'right' ? <TextAlignRight20Regular /> : target?.align === 'justify' ? <TextAlignJustify20Regular /> : <TextAlignLeft20Regular />
  const alignItem = (value: Align, label: string, icon: React.ReactElement): React.JSX.Element => (
    <MenuItem key={value} icon={icon} onClick={() => target?.setAlign(value)}>
      {label}
    </MenuItem>
  )

  // When the file's font is not installed and another stands in for it, say so (until the font is changed on purpose).
  const match = target?.fileFont ? explainMatch(target.fileFont, system) : null
  const substituted = state === 'ready' && !!match && (match.via === 'prefix' || match.via === 'class' || match.via === 'default') && s?.family === match.family
  const fileFontName = target?.fileFont ? target.fileFont.replace(/^[A-Z]{6}\+/, '') : ''
  const standInName = s?.family ? s.family.replace(/^(std|sys):/, '') : ''
  // A family that is not in the list (the file's own font is not installed) still shows as chosen.
  const known = s?.family ? [...standard, ...installed].some((family) => family.key === s.family) : true

  return (
    <div className={styles.root}>
      <Select aria-label="Font" size="small" disabled={off} value={s?.family ?? ''} onChange={(_event, data) => target?.apply({ family: data.value })}>
        {s?.family === null && <option value="">(several fonts)</option>}
        {!known && s?.family && <option value={s.family}>{s.family.replace(/^(std|sys):/, '')}</option>}
        <optgroup label="Standard PDF fonts">
          {standard.map((family) => (
            <option key={family.key} value={family.key}>
              {family.label}
            </option>
          ))}
        </optgroup>
        <optgroup label={state === 'ready' ? 'Fonts on this computer' : 'Fonts on this computer (loading)'}>
          {installed.map((family) => (
            <option key={family.key} value={family.key}>
              {family.label}
            </option>
          ))}
        </optgroup>
      </Select>

      {substituted && (
        <Text className={styles.muted} size={200} role="status" data-font-substitute>
          {`The font in this file, ${fileFontName}, is not installed here, so ${standInName} is used.`}
        </Text>
      )}

      <div className={styles.row}>
        <datalist id="pdf-text-sizes">
          {SIZES.map((size) => (
            <option key={size} value={size} />
          ))}
        </datalist>
        <Input
          className={styles.size}
          size="small"
          aria-label="Font size"
          disabled={off}
          input={{ list: 'pdf-text-sizes' }}
          value={s?.size === null || s?.size === undefined ? '' : String(Math.round(s.size * 100) / 100)}
          onChange={(_event, data) => {
            const next = Number(data.value)
            if (data.value !== '' && Number.isFinite(next) && next >= 1 && next <= 400) target?.apply({ size: Math.round(next * 100) / 100 })
          }}
        />
        <div className={styles.gap} />
        {toggle('Bullets', <TextBulletListLtr20Regular />, target?.list === 'bullet', () => target?.toggleList('bullet'))}
        {toggle('Numbering', <TextNumberListLtr20Regular />, target?.list === 'number', () => target?.toggleList('number'))}
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Tooltip content="Alignment" relationship="label">
              <Button size="small" appearance="subtle" icon={alignIcon} aria-label="Alignment" disabled={off} onMouseDown={keep} />
            </Tooltip>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {alignItem('left', 'Align left', <TextAlignLeft20Regular />)}
              {alignItem('center', 'Align centre', <TextAlignCenter20Regular />)}
              {alignItem('right', 'Align right', <TextAlignRight20Regular />)}
              {alignItem('justify', 'Justify', <TextAlignJustify20Regular />)}
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>

      <div className={styles.row}>
        {toggle('Bold', <TextBold20Regular />, s?.bold === true, () => target?.apply({ bold: s?.bold !== true }), !!font && !font.hasBold)}
        {toggle('Italic', <TextItalic20Regular />, s?.italic === true, () => target?.apply({ italic: s?.italic !== true }), !!font && !font.hasItalic)}
        {toggle('Underline', <TextUnderline20Regular />, s?.underline === true, () => target?.apply({ underline: s?.underline !== true }))}
        {toggle('Superscript', <TextSuperscript20Regular />, s?.rise === 1, () => target?.apply({ rise: s?.rise === 1 ? 0 : 1 }))}
        {toggle('Subscript', <TextSubscript20Regular />, s?.rise === -1, () => target?.apply({ rise: s?.rise === -1 ? 0 : -1 }))}
      </div>

      <div className={styles.row} role="group" aria-label="Spacing">
        <Tooltip content="Line spacing (a multiple of the font size)" relationship="label">
          <div className={styles.field}>
            <TextLineSpacing20Regular />
            <NumberBox className={styles.fieldInput} label="Line spacing" value={target?.lineSpacing ?? null} min={0.5} max={5} step={0.05} disabled={off} onChange={(value) => target?.setSpacing({ lineSpacing: value })} />
          </div>
        </Tooltip>
        <Tooltip content="Space after each paragraph (points)" relationship="label">
          <div className={styles.field}>
            <Text size={200}>¶</Text>
            <NumberBox className={styles.fieldInput} label="Paragraph spacing" value={target?.paragraphSpacing ?? null} min={0} max={200} step={1} disabled={off} onChange={(value) => target?.setSpacing({ paragraphSpacing: value })} />
          </div>
        </Tooltip>
        <Tooltip content="Horizontal scale of the letters (percent)" relationship="label">
          <div className={styles.field}>
            <Text size={200}>↔</Text>
            <NumberBox className={styles.fieldInput} label="Horizontal scale" value={target ? target.hscale * 100 : null} min={25} max={400} step={5} disabled={off} onChange={(value) => target?.setSpacing({ hscale: value / 100 })} />
          </div>
        </Tooltip>
      </div>

      <ColorSwatches
        colors={SWATCHES}
        value={s?.color != null ? hex(s.color) : null}
        label="Text colour"
        itemLabel="Colour"
        custom
        disabled={off}
        onChange={(color) => target?.apply({ color: parseInt(color.slice(1), 16) })}
      />

      {typing?.artifact && (
        <>
          <Checkbox
            checked={typing.artifact.scope === 'all'}
            label={`Apply to all ${typing.artifact.pages ? `${typing.artifact.pages.length} pages` : 'pages'} that have it`}
            onChange={(_event, data) => setScope(data.checked ? 'all' : 'page')}
          />
          <Text className={styles.muted} size={200}>
            {`This is a ${typing.artifact.info.kind === 'bates' ? 'Bates number' : typing.artifact.info.kind}. ${
              typing.artifact.scope === 'all' ? 'Use {page}, {pages} and {date} for what changes from page to page.' : 'Only this page changes.'
            }`}
          </Text>
        </>
      )}
    </div>
  )
}
