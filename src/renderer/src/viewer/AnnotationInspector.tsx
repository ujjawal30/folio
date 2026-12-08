import { useState } from 'react'
import { PdfAnnotationSubtype } from '@embedpdf/models'
import { makeStyles, Text, Textarea, tokens } from '@fluentui/react-components'
import { Delete20Regular } from '@fluentui/react-icons'
import type { PdfAnnotationObject } from '../engine/types'
import { changeAnnotation, deleteAnnotation } from '../store/edits'
import { isMeasurement, colorOf, hasFontSize, hasStrokeWidth, widthOf, withColor, withContents, withWidth } from './annotationStyle'
import { PALETTE, REDACT_FILLS, useToolStyles, type ToolId } from './markupTools'
import { ActionButton, ActionGrid, ColorSwatches, FormSection, NumberField, OpacityField, PanelHeader, PropertyGrid, PropertyRow } from '../ui/index'
import { FontSizeField } from './panels/TextStyleFields'
import { CommentNote20Regular } from '@fluentui/react-icons'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' },
  muted: { color: tokens.colorNeutralForeground3 },
  rows: { display: 'grid', gridTemplateColumns: 'minmax(64px, max-content) minmax(0, 1fr)', columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalXS, margin: 0 },
  term: { color: tokens.colorNeutralForeground3 },
  value: { margin: 0, overflowWrap: 'anywhere' }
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
  const showOpacity = opacity !== undefined && OPACITY_TYPES.has(annotation.type)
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
      <PanelHeader title={name} icon={<CommentNote20Regular />} onClose={onClose} />
      {(isMark || color !== undefined || showOpacity || hasStrokeWidth(annotation) || hasFontSize(annotation)) && (
        <FormSection title="Appearance">
          <PropertyGrid>
            {(isMark || color !== undefined) && (
              <PropertyRow label={isMark ? 'Fill' : 'Colour'} stacked>
                {isMark ? (
                  <ColorSwatches
                    colors={REDACT_FILLS}
                    value={fill}
                    label="Colour"
                    itemLabel="Fill"
                    onChange={(swatch) => {
                      const value = Number.parseInt(swatch.slice(1), 16)
                      const luminance = 0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)
                      change({ ...annotation, color: swatch, overlayColor: luminance < 140 ? '#FFFFFF' : '#000000' } as PdfAnnotationObject)
                    }}
                  />
                ) : (
                  <ColorSwatches
                    colors={PALETTE}
                    value={color}
                    onChange={(swatch) => {
                      change(withColor(annotation, swatch))
                      if (tool) setStyle(tool, { color: swatch })
                    }}
                  />
                )}
              </PropertyRow>
            )}
            {showOpacity && (
              <PropertyRow label="Opacity">
                <OpacityField value={opacity ?? 1} onChange={(value) => change({ ...annotation, opacity: value } as PdfAnnotationObject)} />
              </PropertyRow>
            )}
            {(hasStrokeWidth(annotation) || hasFontSize(annotation)) && (
              <PropertyRow label={hasFontSize(annotation) ? 'Text size' : 'Line width'}>
                {hasFontSize(annotation) ? (
                  <FontSizeField value={Math.round(widthOf(annotation))} commit="blur" onChange={(size) => change(withWidth(annotation, size))} />
                ) : (
                  <NumberField label="Line width" value={Math.round(widthOf(annotation) * 10) / 10} min={0.25} max={72} step={0.5} unit="pt" digits={2} commit="blur" onChange={(size) => change(withWidth(annotation, size))} />
                )}
              </PropertyRow>
            )}
          </PropertyGrid>
        </FormSection>
      )}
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
      <FormSection title="Actions" last>
        <ActionGrid label="Actions">
          <ActionButton danger label="Delete" icon={<Delete20Regular />} onClick={() => void deleteAnnotation(tabId, page, annotation)} />
        </ActionGrid>
      </FormSection>
    </div>
  )
}
