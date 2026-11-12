import { useEffect, useState } from 'react'
import { Button, makeStyles, Text, tokens, Tooltip } from '@fluentui/react-components'
import {
  Comment20Regular,
  CopySelect20Regular,
  EyeOff20Regular,
  Highlight20Regular,
  TextEditStyle20Regular,
  TextStrikethrough20Regular,
  TextUnderline20Regular
} from '@fluentui/react-icons'
import { enterMode } from '../store/actions'
import { selectAnnotation } from '../store/edits'
import { isAllowed } from '../store/permissions'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { applyTextComment, applyTextMarkup, applyTextRedaction } from './selectionMarkup'

const useStyles = makeStyles({
  popup: {
    position: 'absolute',
    zIndex: 25,
    width: '236px',
    padding: tokens.spacingVerticalXS,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: surfaces.panel,
    border: `1px solid ${surfaces.stroke}`,
    boxShadow: tokens.shadow16
  },
  icons: { display: 'flex', justifyContent: 'space-between', paddingBottom: tokens.spacingVerticalXS, borderBottom: `1px solid ${surfaces.stroke}` },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    boxSizing: 'border-box',
    marginTop: tokens.spacingVerticalXXS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    border: 'none',
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    ':disabled': { color: tokens.colorNeutralForegroundDisabled, cursor: 'default', backgroundColor: 'transparent' }
  }
})

const POPUP_WIDTH = 236
const MARK_MODES = ['view', 'comment', 'fillsign']

/**
 * The strip that appears under selected text, like Acrobat's: mark it up, copy it, or edit it. It follows the
 * selection, waits while the mouse button is down, and never takes focus (so the selection survives a click).
 */
export function SelectionPopup({ tabId, container }: { tabId: string; container: React.RefObject<HTMLElement | null> }): React.JSX.Element | null {
  const styles = useStyles()
  const info = useWorkspace((s) => s.documents[tabId])
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null)
  const engineId = info?.engineId

  useEffect(() => {
    let dragging = false
    let frame = 0
    const update = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const state = useWorkspace.getState()
        const view = state.views[tabId]
        const host = container.current
        const selection = window.getSelection()
        if (dragging || !selection || selection.isCollapsed || !host || !view || state.activeTabId !== tabId) return setPosition(null)
        if (view.tool !== 'select' || view.panTool || !MARK_MODES.includes(view.mode)) return setPosition(null)
        const anchor = selection.anchorNode instanceof Element ? selection.anchorNode : selection.anchorNode?.parentElement
        const layer = anchor?.closest<HTMLElement>('[data-text-layer]')
        if (!layer || layer.dataset.doc !== String(engineId)) return setPosition(null)
        const rects = [...selection.getRangeAt(0).getClientRects()].filter((r) => r.width > 1 && r.height > 1)
        const last = rects[rects.length - 1]
        if (!last) return setPosition(null)
        const bounds = host.getBoundingClientRect()
        const x = Math.min(Math.max(8, last.left - bounds.left), Math.max(8, bounds.width - POPUP_WIDTH - 8))
        setPosition({ x, y: Math.min(last.bottom - bounds.top + 6, bounds.height - 150) })
      })
    }
    const onDown = (event: MouseEvent): void => {
      if (container.current?.contains(event.target as Node) && !(event.target as HTMLElement).closest('[data-selection-popup]')) {
        dragging = true
        setPosition(null)
      }
    }
    const onUp = (): void => {
      dragging = false
      update()
    }
    document.addEventListener('selectionchange', update)
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('mouseup', onUp, true)
    window.addEventListener('scroll', update, true)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('selectionchange', update)
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('mouseup', onUp, true)
      window.removeEventListener('scroll', update, true)
    }
  }, [tabId, engineId, container])

  if (!position || !info) return null
  const canCopy = isAllowed(info.security, 'copy')
  const keep = (event: React.MouseEvent): void => event.preventDefault()

  const icon = (label: string, element: React.ReactElement, run: () => void): React.JSX.Element => (
    <Tooltip content={label} relationship="label">
      <Button appearance="subtle" size="small" icon={element} aria-label={label} onMouseDown={keep} onClick={run} />
    </Tooltip>
  )

  const comment = async (): Promise<void> => {
    const id = await applyTextComment(tabId)
    if (!id) return
    const { patchView } = useWorkspace.getState()
    patchView(tabId, { mode: 'comment', tool: 'select', rightPanel: 'comments' })
    selectAnnotation(tabId, id)
  }

  return (
    <div className={styles.popup} style={{ left: position.x, top: position.y }} data-selection-popup="" onMouseDown={keep} role="toolbar" aria-label="Selected text">
      <div className={styles.icons}>
        {icon('Add a comment', <Comment20Regular />, () => void comment())}
        {icon('Highlight', <Highlight20Regular />, () => void applyTextMarkup(tabId, 'highlight'))}
        {icon('Underline', <TextUnderline20Regular />, () => void applyTextMarkup(tabId, 'underline'))}
        {icon('Strikethrough', <TextStrikethrough20Regular />, () => void applyTextMarkup(tabId, 'strikeout'))}
        {icon('Squiggly underline', <TextEditStyle20Regular />, () => void applyTextMarkup(tabId, 'squiggly'))}
        {icon('Mark for redaction', <EyeOff20Regular />, () => void applyTextRedaction(tabId).then((ok) => ok && enterMode(tabId, 'redact')))}
      </div>
      <button
        type="button"
        className={styles.row}
        disabled={!canCopy}
        title={canCopy ? undefined : 'The document owner does not allow copying'}
        onMouseDown={keep}
        onClick={() => {
          document.execCommand('copy')
          window.getSelection()?.removeAllRanges()
        }}
      >
        <CopySelect20Regular />
        <Text>Copy text</Text>
      </button>
      <button type="button" className={styles.row} onMouseDown={keep} onClick={() => enterMode(tabId, 'edit', 'edit-text')}>
        <TextEditStyle20Regular />
        <Text>Edit text</Text>
      </button>
    </div>
  )
}
