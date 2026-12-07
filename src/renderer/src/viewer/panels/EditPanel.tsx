import { useState } from 'react'
import { Button, makeStyles, Text, tokens } from '@fluentui/react-components'
import {
  ArrowRotateClockwise20Regular,
  ArrowRotateCounterclockwise20Regular,
  Delete20Regular,
  FlipHorizontal20Regular,
  FlipVertical20Regular,
  Image20Regular,
  ImageArrowCounterclockwise20Regular,
  Shapes20Regular,
  TextT20Regular,
  MultiselectLtr20Regular
} from '@fluentui/react-icons'
import { frameTransform } from '../affine'
import { arrangeSelection, deleteSelection, orderObjects, reshapeSelection, replaceImage, selectionBox, transformSelection, useActiveSelection, useObjectEdit } from '../../store/objectedit'
import { POINTS_PER_UNIT, useSettings } from '../../store/preferences'
import { useActiveSession } from '../../store/textedit'
import { Disclosure, FormSection, IconTile, NumberField, PropertyGrid, PropertyRow } from '../../ui/index'
import { FormatText } from './FormatText'
import { ArrangeGrid } from './FormPanel'

const useStyles = makeStyles({
  header: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}` },
  headerText: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  oneLine: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  muted: { color: tokens.colorNeutralForeground3 },
  actions: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: tokens.spacingHorizontalS },
  action: { justifyContent: 'flex-start' },
  fields: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalS }
})

/**
 * The icon of a stacking-order choice (Fluent has none): two overlapping squares, the one that moves drawn solid, and an arrow up
 * (towards the front) or down (towards the back), single for one step and double for all the way.
 */
function OrderIcon({ solid, steps }: { solid: 'front' | 'back'; steps: 1 | 2 }): React.JSX.Element {
  const up = solid === 'front'
  const head = (y: number): string => (up ? `M14.5 ${y + 2.5} L17 ${y} L19.5 ${y + 2.5}` : `M14.5 ${y - 2.5} L17 ${y} L19.5 ${y - 2.5}`)
  return (
    <svg width="20" height="20" viewBox="0 0 22 20" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="1.5" y="8.5" width="8" height="8" rx="1" fill={solid === 'back' ? 'currentColor' : 'none'} />
      <rect x="5.5" y="3.5" width="8" height="8" rx="1" fill={solid === 'front' ? 'currentColor' : 'none'} />
      <path d={up ? 'M17 15 V4' : 'M17 5 V16'} />
      <path d={head(up ? 4 : 16)} />
      {steps === 2 && <path d={head(up ? 7 : 13)} />}
    </svg>
  )
}

const KIND_NAMES = { image: 'Picture', path: 'Shape', shading: 'Gradient', form: 'Group' } as const

/** The digits to show a length in a unit. */
const digitsOf = (unit: string): number => (unit === 'in' || unit === 'cm' ? 2 : 1)

/** What is selected, in a line: what it is and how big, so the controls below have something to be about. */
function SelectionHeader(): React.JSX.Element | null {
  const styles = useStyles()
  const typing = useActiveSession()
  const selection = useActiveSelection()
  const unit = useSettings((s) => s.settings.units)
  if (!typing && !selection) return null
  const items = (selection?.objects.length ?? 0) + (selection?.blocks.length ?? 0)
  let title: string
  let icon: React.ReactElement = <MultiselectLtr20Regular />
  let detail = ''
  if (typing) {
    title = typing.isNew ? 'New text' : 'Editing text'
    icon = <TextT20Regular />
    detail = `${typing.family.replace(/^(std|sys):/, '')} · ${Math.round(typing.size * 10) / 10} pt`
  } else if (selection && selection.objects.length === 0) {
    title = selection.blocks.length === 1 ? 'Text block' : `${selection.blocks.length} text blocks`
    icon = <TextT20Regular />
  } else if (selection && selection.blocks.length === 0 && selection.objects.length === 1) {
    const [only] = selection.objects
    title = KIND_NAMES[only.kind] ?? 'Object'
    icon = only.kind === 'image' ? <Image20Regular /> : <Shapes20Regular />
  } else {
    title = `${items} objects`
  }
  if (selection && !typing) {
    const box = selectionBox(selection.objects, selection.blocks)
    if (box) {
      const k = POINTS_PER_UNIT[unit]
      const d = digitsOf(unit)
      detail = `${(box.width / k).toFixed(d)} × ${(box.height / k).toFixed(d)} ${unit} · page ${selection.page + 1}`
    }
  }
  return (
    <div className={styles.header} role="status" aria-label="Selection" data-selection-header>
      <IconTile size={32}>{icon}</IconTile>
      <div className={styles.headerText}>
        <Text weight="semibold" size={300} className={styles.oneLine}>
          {title}
        </Text>
        {detail && (
          <Text size={200} className={`${styles.oneLine} ${styles.muted}`}>
            {detail}
          </Text>
        )}
      </div>
    </div>
  )
}

/**
 * Where the selection is and how big, in the unit chosen in Settings, measured from the page's top-left corner. Typing a number
 * and leaving the box (or Enter) moves or resizes the selection in one undo step; a selection of text alone has no height of its
 * own (its lines make it), so that box only shows it.
 */
function PositionAndSize(): React.JSX.Element | null {
  const styles = useStyles()
  const selection = useActiveSelection()
  const busy = useObjectEdit((s) => s.busy)
  const unit = useSettings((s) => s.settings.units)
  if (!selection) return null
  const box = selectionBox(selection.objects, selection.blocks)
  if (!box) return null
  const k = POINTS_PER_UNIT[unit]
  const d = digitsOf(unit)
  const textOnly = selection.objects.length === 0
  const set = (patch: Partial<{ x: number; y: number; width: number; height: number }>): void => {
    const next = { ...box, ...patch }
    void transformSelection(selection.tabId, selection.page, selection.objects, selection.blocks, frameTransform(box, next), 'Move and resize')
  }
  const field = (label: string, key: 'x' | 'y' | 'width' | 'height', disabled = false): React.JSX.Element => (
    <PropertyRow label={label}>
      <NumberField
        label={label}
        value={box[key] / k}
        min={key === 'width' || key === 'height' ? 0.05 : -1000}
        max={20000}
        step={unit === 'pt' || unit === 'mm' ? 1 : 0.05}
        digits={d}
        unit={unit}
        commit="blur"
        disabled={busy || disabled}
        onChange={(value) => set({ [key]: value * k })}
      />
    </PropertyRow>
  )
  return (
    <FormSection title="Position and size">
      <PropertyGrid>
        {field('Left', 'x')}
        {field('Top', 'y')}
        {field('Width', 'width')}
        {field('Height', 'height', textOnly)}
      </PropertyGrid>
      {textOnly && (
        <Text size={200} className={styles.muted}>
          Text takes the height its lines need.
        </Text>
      )}
    </FormSection>
  )
}

/** What can be done to the pictures and shapes selected on the page: flip, turn, replace, line up, restack, delete. */
function AdjustObjects(): React.JSX.Element | null {
  const styles = useStyles()
  const selection = useActiveSelection()
  const busy = useObjectEdit((s) => s.busy)
  const [aligning, setAligning] = useState(false)
  const [ordering, setOrdering] = useState(false)
  if (!selection || selection.objects.length === 0) return null
  const { tabId, objects, blocks } = selection
  const count = objects.length + blocks.length
  const shapesOnly = blocks.length === 0
  const onePicture = shapesOnly && objects.length === 1 && objects[0].kind === 'image'
  const alignOpen = aligning && count >= 2
  const orderOpen = ordering && shapesOnly
  const action = (label: string, icon: React.ReactElement, onClick: () => void, disabled: boolean): React.JSX.Element => (
    <Button className={styles.action} appearance="subtle" size="small" icon={icon} disabled={busy || disabled} onMouseDown={(event) => event.preventDefault()} onClick={onClick}>
      {label}
    </Button>
  )
  return (
    <>
      <FormSection title="Transform">
        <div className={styles.actions} role="group" aria-label="Transform">
          {action('Flip vertical', <FlipVertical20Regular />, () => void reshapeSelection(tabId, 'flip-vertical'), !shapesOnly)}
          {action('Flip horizontal', <FlipHorizontal20Regular />, () => void reshapeSelection(tabId, 'flip-horizontal'), !shapesOnly)}
          {action('Rotate left', <ArrowRotateCounterclockwise20Regular />, () => void reshapeSelection(tabId, 'turn-left'), !shapesOnly)}
          {action('Rotate right', <ArrowRotateClockwise20Regular />, () => void reshapeSelection(tabId, 'turn-right'), !shapesOnly)}
        </div>
      </FormSection>
      <FormSection title="Arrange">
        <div className={styles.actions} role="group" aria-label="Arrange">
          {action('Replace image', <ImageArrowCounterclockwise20Regular />, () => void replaceImage(tabId), !onePicture)}
          {action('Delete', <Delete20Regular />, () => void deleteSelection(tabId, selection.page, objects, blocks), false)}
        </div>
        <Disclosure label="Order" id="edit-order" open={orderOpen} onToggle={() => setOrdering((on) => !on)} disabled={busy || !shapesOnly} hint="Order applies to pictures and shapes, not text.">
          <div className={styles.actions} role="group" aria-label="Order">
            {action('Bring to front', <OrderIcon solid="front" steps={2} />, () => void orderObjects(tabId, selection.page, objects, 'front'), false)}
            {action('Bring forward', <OrderIcon solid="front" steps={1} />, () => void orderObjects(tabId, selection.page, objects, 'forward'), false)}
            {action('Send backward', <OrderIcon solid="back" steps={1} />, () => void orderObjects(tabId, selection.page, objects, 'backward'), false)}
            {action('Send to back', <OrderIcon solid="back" steps={2} />, () => void orderObjects(tabId, selection.page, objects, 'back'), false)}
          </div>
        </Disclosure>
        <Disclosure label="Align and size" id="edit-align-grid" open={alignOpen} onToggle={() => setAligning((on) => !on)} disabled={busy || count < 2} hint="Select two or more objects to line them up or match their size.">
          <ArrangeGrid nested count={count} onArrange={(how) => void arrangeSelection(tabId, how)} />
        </Disclosure>
      </FormSection>
    </>
  )
}

/**
 * What the Edit panel shows for what is selected, as Acrobat's does: what is selected, Format text for text being typed in or text
 * blocks selected, where it is and how big, and Adjust objects for pictures and shapes; with nothing selected, only a hint.
 */
export function EditContext(): React.JSX.Element {
  const styles = useStyles()
  const typing = useActiveSession()
  const selection = useActiveSelection()
  const textSelected = !!typing || (selection?.blocks.length ?? 0) > 0
  const objectsSelected = (selection?.objects.length ?? 0) > 0
  return (
    <div data-edit-panel>
      <SelectionHeader />
      {textSelected && (
        <div role="group" aria-label="Format text">
          <FormatText />
        </div>
      )}
      {!typing && selection && <PositionAndSize />}
      {objectsSelected && <AdjustObjects />}
      {!textSelected && !objectsSelected && (
        <FormSection last>
          <Text className={styles.muted} size={200}>
            Click text or an object on the page to edit it. Shift-click or drag a rectangle to select several.
          </Text>
        </FormSection>
      )}
    </div>
  )
}
