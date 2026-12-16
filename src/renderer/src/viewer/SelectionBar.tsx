import { Button, makeStyles, tokens, Tooltip } from '@fluentui/react-components'
import { Comment20Regular, Delete20Regular, PanelRight20Regular } from '@fluentui/react-icons'
import { PdfAnnotationSubtype } from '@embedpdf/models'
import type { PdfAnnotationObject } from '../engine/types'
import { changeAnnotation, deleteAnnotation, editAnnotation } from '../store/edits'
import { useWorkspace } from '../store/workspace'
import { colorOf, hasFontSize, hasStrokeWidth, widthOf, withColor, withWidth } from './annotationStyle'
import { PALETTE, REDACT_FILLS, useToolStyles, type ToolId } from './markupTools'
import { ColorSwatches, SizeField } from '../ui/index'

const useStyles = makeStyles({
  bar: {
    position: 'absolute',
    zIndex: 20,
    // The layer this sits in ignores the mouse unless a drawing tool is active, and children inherit that.
    pointerEvents: 'auto',
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    padding: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    boxShadow: tokens.shadow16,
    whiteSpace: 'nowrap'
  },
  divider: { width: '1px', alignSelf: 'stretch', backgroundColor: tokens.colorNeutralStroke2 }
})

interface SelectionBarProps {
  tabId: string
  page: number
  annotation: PdfAnnotationObject
  /** CSS pixels per point. */
  scale: number
  /** Tool whose defaults should follow the colour the user picks. */
  tool: ToolId
}

/** Floating colour, size, comment and delete controls over the selected annotation. */
export function SelectionBar({ tabId, page, annotation, scale, tool }: SelectionBarProps): React.JSX.Element {
  const styles = useStyles()
  const setStyle = useToolStyles((s) => s.setStyle)
  const color = colorOf(annotation)
  const sizeValue = widthOf(annotation)
  const top = annotation.rect.origin.y * scale
  const placeAbove = top > 48
  const isMark = annotation.type === PdfAnnotationSubtype.REDACT
  const fill = (annotation as unknown as { color?: string }).color ?? '#000000'

  return (
    <div
      data-annotation-ui
      className={styles.bar}
      style={{
        left: Math.max(0, annotation.rect.origin.x * scale),
        top: placeAbove ? top - 44 : (annotation.rect.origin.y + annotation.rect.size.height) * scale + 8
      }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {isMark && (
        <ColorSwatches
          colors={REDACT_FILLS}
          value={fill}
          label="Fill"
          onChange={(swatch) => {
            const dark = Number.parseInt(swatch.slice(1), 16)
            const luminance = 0.299 * ((dark >> 16) & 255) + 0.587 * ((dark >> 8) & 255) + 0.114 * (dark & 255)
            void changeAnnotation(tabId, page, { ...annotation, color: swatch, overlayColor: luminance < 140 ? '#FFFFFF' : '#000000' } as PdfAnnotationObject)
          }}
        />
      )}
      {!isMark && color !== undefined && (
        <ColorSwatches
          colors={PALETTE}
          value={color}
          onChange={(swatch) => {
            void changeAnnotation(tabId, page, withColor(annotation, swatch))
            setStyle(tool, { color: swatch })
          }}
        />
      )}
      {(hasStrokeWidth(annotation) || hasFontSize(annotation)) && (
        <>
          <div className={styles.divider} />
          <SizeField kind={hasFontSize(annotation) ? 'text' : 'line'} value={Math.round(sizeValue)} onChange={(size) => void changeAnnotation(tabId, page, withWidth(annotation, size))} />
        </>
      )}
      <div className={styles.divider} />
      <Tooltip content={isMark ? 'Edit overlay text' : 'Add or edit comment'} relationship="label">
        <Button
          size="small"
          appearance="subtle"
          icon={<Comment20Regular />}
          onClick={() => editAnnotation(tabId, annotation.id)}
        />
      </Tooltip>
      <Tooltip content="Properties" relationship="label">
        <Button size="small" appearance="subtle" icon={<PanelRight20Regular />} aria-label="Properties" onClick={() => useWorkspace.getState().patchView(tabId, { inspectorOpen: true, inspectSelection: true })} />
      </Tooltip>
      <Tooltip content="Delete (Del)" relationship="label">
        <Button
          size="small"
          appearance="subtle"
          icon={<Delete20Regular />}
          onClick={() => void deleteAnnotation(tabId, page, annotation)}
        />
      </Tooltip>
    </div>
  )
}
