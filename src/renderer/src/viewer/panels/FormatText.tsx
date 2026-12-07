import { useEffect, useMemo, useState } from 'react'
import { Button, Checkbox, makeStyles, Text, tokens, Tooltip } from '@fluentui/react-components'
import {
  Add16Regular,
  Subtract16Regular,
  TextAlignCenter20Regular,
  TextAlignJustify20Regular,
  TextAlignLeft20Regular,
  TextAlignRight20Regular,
  TextBold20Regular,
  TextBulletListLtr20Regular,
  TextItalic20Regular,
  TextNumberListLtr20Regular,
  TextSubscript20Regular,
  TextSuperscript20Regular,
  TextUnderline20Regular
} from '@fluentui/react-icons'
import { formatBlocks, useActiveSelection } from '../../store/objectedit'
import { docFromBlock, type RunStyle } from '../../store/richtext'
import { type Align, baseStyle, useActiveSession, useTextEdit } from '../../store/textedit'
import { currentEditor, listKindAtSelection, selectionStyle, setStyle, toggleList, watchEditor, type Mixed } from '../richEditor'
import { explainMatch, resolveFont, useFonts } from '../textFonts'
import { ColorSwatches, FormSection, NumberField, PropertyGrid, PropertyRow, Segmented, type SegmentItem } from '../../ui/index'
import { FontPicker } from './FontPicker'

const SWATCHES = ['#000000', '#7A7574', '#E81123', '#E3008C', '#8764B8', '#0078D4', '#107C10', '#FFFFFF']

const useStyles = makeStyles({
  row: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, flexWrap: 'wrap' },
  stepper: { display: 'inline-flex', alignItems: 'center', gap: '2px' },
  sizeBox: { width: '76px' },
  muted: { color: tokens.colorNeutralForeground3 }
})

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`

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
 * The Format text part of the Edit panel, in three sections as Acrobat's is: Font (family, size, bold, italic, underline, raised and
 * lowered), Paragraph (alignment, lists, spacing) and Colour. With a caret or a selection in the text being typed in, the controls
 * change that; with text blocks selected as a whole, they change all of each block.
 */
export function FormatText(): React.JSX.Element {
  const styles = useStyles()
  const typing = useActiveSession()
  const setScope = useTextEdit((s) => s.setScope)
  const system = useFonts((s) => s.system)
  const state = useFonts((s) => s.state)
  useEffect(() => useFonts.getState().load(), [])
  const target = useTarget()

  const off = !target
  const s = target?.style
  const font = s && s.family !== null ? resolveFont({ family: s.family, bold: !!s.bold, italic: !!s.italic }, system) : null

  // When the file's font is not installed and another stands in for it, say so (until the font is changed on purpose).
  const match = target?.fileFont ? explainMatch(target.fileFont, system) : null
  const substituted = state === 'ready' && !!match && (match.via === 'prefix' || match.via === 'class' || match.via === 'default') && s?.family === match.family
  const fileFontName = target?.fileFont ? target.fileFont.replace(/^[A-Z]{6}\+/, '') : ''
  const standInName = s?.family ? s.family.replace(/^(std|sys):/, '') : ''

  const sizeStep = (direction: 1 | -1): void => {
    if (s?.size == null) return
    const step = s.size < 12 ? 0.5 : 1
    target?.apply({ size: Math.min(400, Math.max(1, Math.round((s.size + direction * step) * 100) / 100)) })
  }
  const align = (value: Align, label: string, icon: React.ReactElement): SegmentItem => ({ label, icon, pressed: target?.align === value, onClick: () => target?.setAlign(value) })

  return (
    <>
      <FormSection title="Font">
        <FontPicker value={s?.family ?? null} disabled={off} loading={state !== 'ready'} onPick={(family) => target?.apply({ family })} />
        {substituted && (
          <Text className={styles.muted} size={200} role="status" data-font-substitute>
            {`The font in this file, ${fileFontName}, is not installed here, so ${standInName} is used.`}
          </Text>
        )}
        <div className={styles.row}>
          <div className={styles.stepper} role="group" aria-label="Font size">
            <Tooltip content="Smaller" relationship="label">
              <Button size="small" appearance="subtle" icon={<Subtract16Regular />} aria-label="Smaller text" disabled={off || s?.size == null} onMouseDown={(event) => event.preventDefault()} onClick={() => sizeStep(-1)} />
            </Tooltip>
            <NumberField className={styles.sizeBox} label="Font size" value={s?.size ?? null} min={1} max={400} step={0.5} unit="pt" disabled={off} onChange={(size) => target?.apply({ size })} />
            <Tooltip content="Larger" relationship="label">
              <Button size="small" appearance="subtle" icon={<Add16Regular />} aria-label="Larger text" disabled={off || s?.size == null} onMouseDown={(event) => event.preventDefault()} onClick={() => sizeStep(1)} />
            </Tooltip>
          </div>
          <Segmented
            label="Character style"
            disabled={off}
            items={[
              { label: 'Bold', icon: <TextBold20Regular />, pressed: s?.bold === true, disabled: !!font && !font.hasBold, onClick: () => target?.apply({ bold: s?.bold !== true }) },
              { label: 'Italic', icon: <TextItalic20Regular />, pressed: s?.italic === true, disabled: !!font && !font.hasItalic, onClick: () => target?.apply({ italic: s?.italic !== true }) },
              { label: 'Underline', icon: <TextUnderline20Regular />, pressed: s?.underline === true, onClick: () => target?.apply({ underline: s?.underline !== true }) }
            ]}
          />
        </div>
        <Segmented
          label="Raised and lowered text"
          disabled={off}
          items={[
            { label: 'Superscript', icon: <TextSuperscript20Regular />, pressed: s?.rise === 1, onClick: () => target?.apply({ rise: s?.rise === 1 ? 0 : 1 }) },
            { label: 'Subscript', icon: <TextSubscript20Regular />, pressed: s?.rise === -1, onClick: () => target?.apply({ rise: s?.rise === -1 ? 0 : -1 }) }
          ]}
        />
      </FormSection>

      <FormSection title="Paragraph">
        <div className={styles.row}>
          <Segmented
            label="Alignment"
            disabled={off}
            items={[
              align('left', 'Align left', <TextAlignLeft20Regular />),
              align('center', 'Align centre', <TextAlignCenter20Regular />),
              align('right', 'Align right', <TextAlignRight20Regular />),
              align('justify', 'Justify', <TextAlignJustify20Regular />)
            ]}
          />
          <Segmented
            label="Lists"
            disabled={off}
            items={[
              { label: 'Bullets', icon: <TextBulletListLtr20Regular />, pressed: target?.list === 'bullet', onClick: () => target?.toggleList('bullet') },
              { label: 'Numbering', icon: <TextNumberListLtr20Regular />, pressed: target?.list === 'number', onClick: () => target?.toggleList('number') }
            ]}
          />
        </div>
        <PropertyGrid>
          <PropertyRow label="Line spacing">
            <NumberField label="Line spacing" value={target?.lineSpacing ?? null} min={0.5} max={5} step={0.05} unit="×" disabled={off} onChange={(value) => target?.setSpacing({ lineSpacing: value })} />
          </PropertyRow>
          <PropertyRow label="Space after">
            <NumberField label="Paragraph spacing" value={target?.paragraphSpacing ?? null} min={0} max={200} step={1} unit="pt" disabled={off} onChange={(value) => target?.setSpacing({ paragraphSpacing: value })} />
          </PropertyRow>
          <PropertyRow label="Character width">
            <NumberField label="Horizontal scale" value={target ? target.hscale * 100 : null} min={25} max={400} step={5} unit="%" disabled={off} onChange={(value) => target?.setSpacing({ hscale: value / 100 })} />
          </PropertyRow>
        </PropertyGrid>
      </FormSection>

      <FormSection title="Colour" last={!typing?.artifact}>
        <ColorSwatches
          colors={SWATCHES}
          value={s?.color != null ? hex(s.color) : null}
          label="Text colour"
          itemLabel="Colour"
          custom
          disabled={off}
          onChange={(color) => target?.apply({ color: parseInt(color.slice(1), 16) })}
        />
      </FormSection>

      {typing?.artifact && (
        <FormSection title="Applies to" last>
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
        </FormSection>
      )}
    </>
  )
}
