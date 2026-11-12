import { useState } from 'react'
import { Button, makeStyles, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Text, tokens, Tooltip } from '@fluentui/react-components'
import {
  AlignLeft20Regular,
  ArrowRotateClockwise20Regular,
  ArrowRotateCounterclockwise20Regular,
  Delete20Regular,
  FlipHorizontal20Regular,
  FlipVertical20Regular,
  ImageArrowCounterclockwise20Regular,
  ReOrder20Regular
} from '@fluentui/react-icons'
import { arrangeSelection, deleteSelection, orderObjects, reshapeSelection, replaceImage, useActiveSelection, useObjectEdit } from '../../store/objectedit'
import { useActiveSession } from '../../store/textedit'
import { surfaces } from '../../theme/surfaces'
import { FormatText } from './FormatText'
import { ArrangeGrid } from './FormPanel'

const useStyles = makeStyles({
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalM}`, borderBottom: `1px solid ${surfaces.stroke}` },
  title: { color: tokens.colorNeutralForeground3, letterSpacing: '0.04em' },
  row: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS, flexWrap: 'wrap' },
  muted: { color: tokens.colorNeutralForeground3 }
})

/** What can be done to the pictures and shapes selected on the page: flip, turn, replace, line up, restack, delete. */
function AdjustObjects(): React.JSX.Element | null {
  const styles = useStyles()
  const selection = useActiveSelection()
  const busy = useObjectEdit((s) => s.busy)
  const [aligning, setAligning] = useState(false)
  if (!selection || selection.objects.length === 0) return null
  const { tabId, objects, blocks } = selection
  const count = objects.length + blocks.length
  const shapesOnly = blocks.length === 0
  const onePicture = shapesOnly && objects.length === 1 && objects[0].kind === 'image'
  const button = (label: string, icon: React.ReactElement, onClick: () => void, disabled: boolean): React.JSX.Element => (
    <Tooltip content={label} relationship="label">
      <Button appearance="subtle" size="small" icon={icon} aria-label={label} disabled={busy || disabled} onMouseDown={(event) => event.preventDefault()} onClick={onClick} />
    </Tooltip>
  )
  return (
    <div className={styles.section} data-edit-panel role="group" aria-label="Adjust objects">
      <Text className={styles.title} size={200} weight="semibold">
        ADJUST OBJECTS
      </Text>
      <div className={styles.row}>
        {button('Flip vertical', <FlipVertical20Regular />, () => void reshapeSelection(tabId, 'flip-vertical'), !shapesOnly)}
        {button('Flip horizontal', <FlipHorizontal20Regular />, () => void reshapeSelection(tabId, 'flip-horizontal'), !shapesOnly)}
        {button('Rotate counterclockwise', <ArrowRotateCounterclockwise20Regular />, () => void reshapeSelection(tabId, 'turn-left'), !shapesOnly)}
        {button('Rotate clockwise', <ArrowRotateClockwise20Regular />, () => void reshapeSelection(tabId, 'turn-right'), !shapesOnly)}
      </div>
      <div className={styles.row}>
        {button('Replace image', <ImageArrowCounterclockwise20Regular />, () => void replaceImage(tabId), !onePicture)}
        {button('Align and size', <AlignLeft20Regular />, () => setAligning((on) => !on), count < 2)}
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Tooltip content="Arrange: bring forward or send back" relationship="label">
              <Button appearance="subtle" size="small" icon={<ReOrder20Regular />} aria-label="Arrange order" disabled={busy || !shapesOnly} />
            </Tooltip>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={() => void orderObjects(tabId, selection.page, objects, 'front')}>Bring to front</MenuItem>
              <MenuItem onClick={() => void orderObjects(tabId, selection.page, objects, 'forward')}>Bring forward</MenuItem>
              <MenuItem onClick={() => void orderObjects(tabId, selection.page, objects, 'backward')}>Send backward</MenuItem>
              <MenuItem onClick={() => void orderObjects(tabId, selection.page, objects, 'back')}>Send to back</MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
        {button('Delete', <Delete20Regular />, () => void deleteSelection(tabId, selection.page, objects, blocks), false)}
      </div>
      {aligning && count >= 2 && <ArrangeGrid count={count} onArrange={(how) => void arrangeSelection(tabId, how)} />}
    </div>
  )
}

/**
 * What the Edit panel shows for what is selected, as Acrobat's does: Format text for text being typed in or text blocks selected,
 * Adjust objects for pictures and shapes; with nothing selected, only a hint.
 */
export function EditContext(): React.JSX.Element {
  const styles = useStyles()
  const typing = useActiveSession()
  const selection = useActiveSelection()
  const textSelected = !!typing || (selection?.blocks.length ?? 0) > 0
  const objectsSelected = (selection?.objects.length ?? 0) > 0
  return (
    <div data-edit-panel>
      {textSelected && (
        <div className={styles.section} role="group" aria-label="Format text">
          <Text className={styles.title} size={200} weight="semibold">
            FORMAT TEXT
          </Text>
          <FormatText />
        </div>
      )}
      {objectsSelected && <AdjustObjects />}
      {!textSelected && !objectsSelected && (
        <div className={styles.section}>
          <Text className={styles.muted} size={200}>
            Click text or an object on the page to edit it. Shift-click or drag a rectangle to select several.
          </Text>
        </div>
      )}
    </div>
  )
}
