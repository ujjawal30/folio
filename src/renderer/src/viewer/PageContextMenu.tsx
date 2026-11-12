import type { Rect } from '@embedpdf/models'
import { Menu, MenuDivider, MenuItem, MenuList, MenuPopover } from '@fluentui/react-components'
import { Checkmark20Regular } from '@fluentui/react-icons'
import { runCommand } from '../commands/registry'
import { enterMode, openSearch } from '../store/actions'
import { addAnnotation, editAnnotation } from '../store/edits'
import { changeOutline } from '../store/outline'
import { useWorkspace } from '../store/workspace'
import { noteAnnotation } from './annotationFactory'
import { useToolStyles } from './markupTools'
import { askForLink } from './CreateLinkDialog'
import { applyTextComment, applyTextMarkup, applyTextRedaction, applyTextReplace } from './selectionMarkup'
import { boxOf, copyWithFormatting, editBlockAt, exportSelection, lookUp } from './selectionActions'
import { hasSignature, useSignatures } from './signatures'
import { pointMenu, useBlockPageScroll } from './pointMenu'

/** Where the menu was opened: the window position, and the page and point on that page (in page points) under it. */
export interface ContextTarget {
  x: number
  y: number
  page: number
  point: { x: number; y: number }
  /** Selected text, if the click was on a selection. */
  selection: string
  /** The selected text as rectangles in page points, by page (taken when the menu opened, since opening it can disturb the selection). */
  rects: Map<number, Rect[]>
}

/** Acrobat's right-click menu, cut down to what this app can do. */
export function PageContextMenu({ tabId, target, onClose }: { tabId: string; target: ContextTarget | null; onClose(): void }): React.JSX.Element | null {
  const view = useWorkspace((s) => s.views[tabId])
  useSignatures((s) => s.signatures)
  const openSignatureDialog = useSignatures((s) => s.openDialog)
  useBlockPageScroll(!!target)
  if (!target || !view) return null

  const selectActive = view.tool === 'select' && !view.panTool
  const patch = useWorkspace.getState().patchView

  const addComment = async (): Promise<void> => {
    patch(tabId, { panTool: false })
    enterMode(tabId, 'comment')
    const style = useToolStyles.getState().styles.note
    const id = await addAnnotation(tabId, target.page, noteAnnotation(target.page, target.point, style))
    if (id) editAnnotation(tabId, id)
  }

  const addBookmark = async (title = `Page ${target.page + 1}`): Promise<void> => {
    const ok = await changeOutline(tabId, 'Add bookmark', { kind: 'add', parent: [], title, page: target.page })
    if (ok) patch(tabId, { rightPanel: 'bookmarks' })
  }

  const signYourself = (): void => {
    if (!hasSignature('signature')) return openSignatureDialog(true, 'signature')
    patch(tabId, { panTool: false })
    enterMode(tabId, 'fillsign', 'fs-signature')
  }

  const place = (run: () => void): (() => void) => () => {
    onClose()
    run()
  }

  const hasSelection = target.selection.trim() !== '' && target.rects.size > 0
  const words = target.selection.replace(/\s+/g, ' ').trim()
  const short = words.length > 24 ? `${words.slice(0, 24)}…` : words

  const comment = (make: () => Promise<string | null>): (() => void) =>
    place(() => {
      void (async () => {
        patch(tabId, { panTool: false })
        enterMode(tabId, 'comment')
        const id = await make()
        if (id) editAnnotation(tabId, id)
      })()
    })

  // Acrobat's menu for selected text: copy, edit, redact, mark up, and what can be made of the words.
  if (hasSelection) {
    return (
      <Menu
        open
        onOpenChange={(_event, data) => {
          if (!data.open) onClose()
        }}
        positioning={pointMenu(target.x, target.y)}
      >
        <MenuPopover>
          <MenuList>
            <MenuItem onClick={place(() => void navigator.clipboard.writeText(target.selection).catch(() => document.execCommand('copy')))}>Copy</MenuItem>
            <MenuItem
              onClick={place(() =>
                void copyWithFormatting(tabId, target.page, target.point, target.selection).then((ok) => {
                  if (!ok) useWorkspace.getState().notify('warning', 'The text could not be put on the clipboard.')
                })
              )}
            >
              Copy with formatting
            </MenuItem>
            <MenuDivider />
            <MenuItem onClick={place(() => void editBlockAt(tabId, target.page, target.point))}>Edit text</MenuItem>
            <MenuItem onClick={place(() => void exportSelection(target.selection))}>Export selection as…</MenuItem>
            <MenuDivider />
            <MenuItem
              onClick={place(() => {
                enterMode(tabId, 'redact', 'redact-text')
                void applyTextRedaction(tabId, target.rects)
              })}
            >
              Redact
            </MenuItem>
            <MenuDivider />
            <MenuItem onClick={place(() => void applyTextMarkup(tabId, 'highlight', target.rects))}>Highlight text</MenuItem>
            <MenuItem onClick={place(() => void applyTextMarkup(tabId, 'strikeout', target.rects))}>Strikethrough text</MenuItem>
            <MenuItem onClick={comment(() => applyTextReplace(tabId, target.rects))}>Add a comment to replace text</MenuItem>
            <MenuItem onClick={comment(() => applyTextComment(tabId, target.rects))}>Add a comment</MenuItem>
            <MenuDivider />
            <MenuItem onClick={place(() => void addBookmark(words.slice(0, 80) || undefined))}>Add bookmark</MenuItem>
            <MenuItem
              onClick={place(() => {
                const [page, rects] = [...target.rects][0]
                askForLink({ tabId, page, rect: boxOf(rects) })
              })}
            >
              Create link…
            </MenuItem>
            <MenuDivider />
            <MenuItem onClick={place(() => lookUp(words))}>Look up “{short}”</MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    )
  }

  return (
    <Menu
      open
      onOpenChange={(_event, data) => {
        if (!data.open) onClose()
      }}
      positioning={pointMenu(target.x, target.y)}
    >
      <MenuPopover>
        <MenuList>
          <MenuItem onClick={place(() => void addComment())}>Add a comment</MenuItem>
          <MenuItem onClick={place(() => void addBookmark())}>Add bookmark</MenuItem>
          <MenuDivider />
          <MenuItem onClick={place(signYourself)}>Sign yourself</MenuItem>
          <MenuDivider />
          <MenuItem
            secondaryContent={selectActive ? <Checkmark20Regular /> : undefined}
            onClick={place(() => patch(tabId, { mode: 'view', tool: 'select', panTool: false }))}
          >
            Select
          </MenuItem>
          <MenuItem
            secondaryContent={view.panTool ? <Checkmark20Regular /> : undefined}
            onClick={place(() => patch(tabId, { mode: 'view', tool: 'select', panTool: true }))}
          >
            Pan
          </MenuItem>
          <MenuItem onClick={place(() => runCommand('view.marqueeZoom'))}>Marquee zoom</MenuItem>
          <MenuItem disabled={view.back.length === 0} onClick={place(() => runCommand('view.previousView'))}>
            Previous view
          </MenuItem>
          <MenuItem onClick={place(() => runCommand('view.rotateView'))}>Rotate clockwise</MenuItem>
          <MenuDivider />
          {target.selection && <MenuItem onClick={place(() => void document.execCommand('copy'))}>Copy</MenuItem>}
          <MenuItem secondaryContent="Ctrl+P" onClick={place(() => runCommand('file.print'))}>
            Print…
          </MenuItem>
          <MenuItem secondaryContent="Ctrl+F" onClick={place(() => openSearch(tabId))}>
            Find
          </MenuItem>
          <MenuDivider />
          <MenuItem secondaryContent="Ctrl+D" onClick={place(() => runCommand('file.properties'))}>
            Document properties…
          </MenuItem>
          <MenuDivider />
          <MenuItem onClick={place(() => enterMode(tabId, 'edit', 'edit-text'))}>Edit PDF</MenuItem>
          <MenuItem
            onClick={place(() => {
              patch(tabId, { panTool: false })
              enterMode(tabId, 'fillsign', 'fs-text')
            })}
          >
            Add text
          </MenuItem>
        </MenuList>
      </MenuPopover>
    </Menu>
  )
}
