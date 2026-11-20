import { useState } from 'react'
import { PdfAnnotationSubtype } from '@embedpdf/models'
import { Button, makeStyles, mergeClasses, Select, Slider, Text, Textarea, tokens } from '@fluentui/react-components'
import { Delete20Regular } from '@fluentui/react-icons'
import type { PdfAnnotationObject } from '../engine/types'
import { changeAnnotation, deleteAnnotation } from '../store/edits'
import { isMeasurement, colorOf, hasFontSize, hasStrokeWidth, widthOf, withColor, withContents, withWidth } from './annotationStyle'
import { PALETTE, REDACT_FILLS, useToolStyles, type ToolId } from './markupTools'
import { FONT_SIZES, WIDTHS } from './toolOptions'
import { FormSection, PanelHeader } from '../ui/index'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' },
  swatches: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS },
  swatch: { width: '24px', height: '24px', padding: 0, borderRadius: '50%', border: `1px solid ${tokens.colorNeutralStroke1}`, cursor: 'pointer' },
  swatchOn: { outline: `2px solid ${tokens.colorBrandStroke1}`, outlineOffset: '1px' },
  row: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM },
  label: { color: tokens.colorNeutralForeground3, minWidth: '64px' },
  grow: { flex: 1, minWidth: 0 },
  muted: { color: tokens.colorNeutralForeground3 },
  rows: { display: 'grid', gridTemplateColumns: 'minmax(64px, max-content) minmax(0, 1fr)', columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalXS, margin: 0 },
  term: { color: tokens.colorNeutralForeground3 },
  value: { margin: 0, overflowWrap: 'anywhere' },
  danger: { color: tokens.colorPaletteRedForeground1 }
})

const NAMES = new Map<PdfAnnotationSubtype, string>([
  [PdfAnnotationSubtype.HIGHLIGHT, 'Highlight'],
  [PdfAnnotationSubtype.UNDERLINE, 'Underline'],
  [PdfAnnotationSubtype.STRIKEOUT, 'Strikethrough'],
  [PdfAnnotationSubtype.SQUIGGLY, 'Squiggly underline'],
  [PdfAnnotationSubtype.TEXT, 'Comment'],
  [PdfAnnotationSubtype.FREETEXT, 'Text box'],
  [PdfAnnotationSubtype.INK, 'Drawing'],
  [PdfAnnotationSubtype.SQUARE, 'Rectangle'],
  [PdfAnnotationSubtype.CIRCLE, 'Circle'],
  [PdfAnnotationSubtype.LINE, 'Line'],
  [PdfAnnotationSubtype.POLYGON, 'Shape'],
  [PdfAnnotationSubtype.POLYLINE, 'Shape'],
  [PdfAnnotationSubtype.STAMP, 'Stamp'],
  [PdfAnnotationSubtype.REDACT, 'Redaction mark']
])

/** Annotations whose ink can be made see-through. */
const OPACITY_TYPES = new Set<PdfAnnotationSubtype>([PdfAnnotationSubtype.HIGHLIGHT, PdfAnnotationSubtype.INK, PdfAnnotationSubtype.SQUARE, PdfAnnotationSubtype.CIRCLE, PdfAnnotationSubtype.LINE])

/** The tool whose defaults follow a colour chosen here, as they do when the floating bar changes one. */
const TOOL_OF_TYPE: Partial<Record<PdfAnnotationSubtype, ToolId>> = {
  [PdfAnnotationSubtype.HIGHLIGHT]: 'highlight',
  [PdfAnnotationSubtype.UNDERLINE]: 'underline',
  [PdfAnnotationSubtype.STRIKEOUT]: 'strikeout',
  [PdfAnnotationSubtype.SQUIGGLY]: 'squiggly',
  [PdfAnnotationSubtype.TEXT]: 'note',
  [PdfAnnotationSubtype.FREETEXT]: 'textbox',
  [PdfAnnotationSubtype.INK]: 'pen',
  [PdfAnnotationSubtype.SQUARE]: 'rectangle',
  [PdfAnnotationSubtype.CIRCLE]: 'ellipse'
}

const pickText = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() !== '' ? value : undefined)

/**
 * What the Inspector shows for the selected annotation: its colour, see-through amount and thickness or text size, its
 * comment, a few facts, and Delete. It is the floating selection bar's controls with room to spare; each change is one
 * undoable step, the same one the bar makes.
 */
export function AnnotationInspector({ tabId, annotation, onClose }: { tabId: string; annotation: PdfAnnotationObject; onClose: () => void }): React.JSX.Element {
  const styles = useStyles()
  const setStyle = useToolStyles((s) => s.setStyle)
  const loose = annotation as unknown as Record<string, unknown>
  const page = annotation.pageIndex
  const isMark = annotation.type === PdfAnnotationSubtype.REDACT
  const measurement = isMeasurement(annotation)
  const color = colorOf(annotation)
  const fill = typeof loose.color === 'string' ? loose.color : '#000000'
  const opacity = typeof loose.opacity === 'number' ? loose.opacity : undefined
  const sizes = hasFontSize(annotation) ? FONT_SIZES : WIDTHS
  const tool = TOOL_OF_TYPE[annotation.type]
  const [comment, setComment] = useState(typeof annotation.contents === 'string' ? annotation.contents : '')
  const name = NAMES.get(annotation.type) ?? 'Annotation'
  const change = (next: PdfAnnotationObject): void => void changeAnnotation(tabId, page, next)

  // Saves what is in the box as it is left (not what the component last remembered, which a re-render in between can leave behind).
  const saveComment = (value: string): void => {
    if (value !== (annotation.contents ?? '')) change(withContents(annotation, value))
  }

  return (
    <div className={styles.root} role="region" aria-label={`${name} properties`} data-inspector="annotation">
      <PanelHeader title={name} onClose={onClose} />
      {(isMark || color !== undefined) && (
        <FormSection title="Colour">
          <div className={styles.swatches} role="group" aria-label="Colour">
            {isMark
              ? REDACT_FILLS.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    aria-label={`Fill ${swatch}`}
                    aria-pressed={fill.toLowerCase() === swatch.toLowerCase()}
                    className={mergeClasses(styles.swatch, fill.toLowerCase() === swatch.toLowerCase() && styles.swatchOn)}
                    style={{ backgroundColor: swatch, borderRadius: '4px' }}
                    onClick={() => {
                      const value = Number.parseInt(swatch.slice(1), 16)
                      const luminance = 0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)
                      change({ ...annotation, color: swatch, overlayColor: luminance < 140 ? '#FFFFFF' : '#000000' } as PdfAnnotationObject)
                    }}
                  />
                ))
              : PALETTE.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    aria-label={`Colour ${swatch}`}
                    aria-pressed={(color ?? '').toLowerCase() === swatch.toLowerCase()}
                    className={mergeClasses(styles.swatch, (color ?? '').toLowerCase() === swatch.toLowerCase() && styles.swatchOn)}
                    style={{ backgroundColor: swatch }}
                    onClick={() => {
                      change(withColor(annotation, swatch))
                      if (tool) setStyle(tool, { color: swatch })
                    }}
                  />
                ))}
          </div>
        </FormSection>
      )}
      {(opacity !== undefined && OPACITY_TYPES.has(annotation.type)) || hasStrokeWidth(annotation) || hasFontSize(annotation) ? (
        <FormSection title="Style">
          {opacity !== undefined && OPACITY_TYPES.has(annotation.type) && (
            <div className={styles.row}>
              <Text size={200} className={styles.label}>
                Opacity
              </Text>
              <Slider className={styles.grow} size="small" min={10} max={100} step={5} value={Math.round(opacity * 100)} aria-label="Opacity" onChange={(_event, data) => change({ ...annotation, opacity: data.value / 100 } as PdfAnnotationObject)} />
              <Text size={200}>{Math.round(opacity * 100)}%</Text>
            </div>
          )}
          {(hasStrokeWidth(annotation) || hasFontSize(annotation)) && (
            <div className={styles.row}>
              <Text size={200} className={styles.label}>
                {hasFontSize(annotation) ? 'Text size' : 'Thickness'}
              </Text>
              <Select className={styles.grow} size="small" aria-label={hasFontSize(annotation) ? 'Font size' : 'Line width'} value={String(Math.round(widthOf(annotation)))} onChange={(_event, data) => change(withWidth(annotation, Number(data.value)))}>
                {sizes.map((size) => (
                  <option key={size} value={size}>
                    {size} pt
                  </option>
                ))}
              </Select>
            </div>
          )}
        </FormSection>
      ) : null}
      {!isMark && (
        <FormSection title={annotation.type === PdfAnnotationSubtype.FREETEXT ? 'Text' : 'Comment'}>
          {measurement ? (
            <Text size={200} className={styles.muted}>
              {annotation.contents}
            </Text>
          ) : (
            <Textarea
              resize="vertical"
              rows={3}
              aria-label={annotation.type === PdfAnnotationSubtype.FREETEXT ? 'Text' : 'Comment'}
              placeholder={annotation.type === PdfAnnotationSubtype.FREETEXT ? 'Type the text' : 'Add a comment'}
              value={comment}
              onChange={(_event, data) => setComment(data.value)}
              onBlur={(event) => saveComment(event.target.value)}
            />
          )}
        </FormSection>
      )}
      <FormSection title="Details">
        <dl className={styles.rows}>
          {(
            [
              ['Page', String(page + 1)],
              ['Author', pickText(loose.author)],
              ['Created', pickText(loose.creationDate)],
              ['Modified', pickText(loose.modified) ?? pickText(loose.modificationDate)]
            ] as [string, string | undefined][]
          )
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} style={{ display: 'contents' }}>
                <dt className={styles.term}>{label}</dt>
                <dd className={styles.value}>{value}</dd>
              </div>
            ))}
        </dl>
      </FormSection>
      <FormSection last>
        <Button size="small" appearance="outline" icon={<Delete20Regular />} className={styles.danger} onClick={() => void deleteAnnotation(tabId, page, annotation)}>
          Delete
        </Button>
      </FormSection>
    </div>
  )
}
