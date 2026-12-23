import { useEffect, useState } from 'react'
import { Button, makeStyles, Menu, MenuDivider, MenuItem, MenuList, MenuPopover, tokens } from '@fluentui/react-components'
import { Delete16Regular } from '@fluentui/react-icons'
import { getEngine } from '../engine/pdfiumEngine'
import type { PageLink } from '../engine/types'
import { describeAddress, OPENABLE, removeLinkFrom, usePlacement } from '../store/content'
import { askForLink } from './CreateLinkDialog'
import { useWorkspace } from '../store/workspace'
import { isCompactFrame } from './Handle'

import { pointMenu, useBlockPageScroll } from './pointMenu'

const useStyles = makeStyles({
  layer: { position: 'absolute', inset: 0, zIndex: 16, pointerEvents: 'none' },
  link: { position: 'absolute', pointerEvents: 'auto', boxSizing: 'border-box', cursor: 'pointer', borderRadius: '6px' },
  editing: {
    outline: `1px dashed color-mix(in srgb, ${tokens.colorPaletteTealForeground2} 65%, transparent)`,
    ':hover': {
      outline: 'none',
      boxShadow: `0 0 0 1px rgba(255, 255, 255, 0.7), inset 0 0 0 1px color-mix(in srgb, var(--colorBrandStroke1) 76%, transparent)`,
      backgroundColor: 'color-mix(in srgb, var(--colorBrandStroke1) 5%, transparent)'
    }
  },
  selected: { backgroundColor: 'color-mix(in srgb, var(--colorBrandStroke1) 8%, transparent)' },
  remove: { position: 'absolute', pointerEvents: 'auto', zIndex: 2 }
})

// Links are read once per page and kept until the document is replaced (a new document id).
const cache = new Map<string, Promise<PageLink[]>>()
function loadLinks(docId: number, page: number): Promise<PageLink[]> {
  const key = `${docId}:${page}`
  const hit = cache.get(key)
  if (hit) return hit
  const promise = getEngine().getPageLinks(docId, page)
  promise.catch(() => cache.delete(key))
  cache.set(key, promise)
  if (cache.size > 100) cache.delete(cache.keys().next().value as string)
  return promise
}

const describe = (link: PageLink): string => (link.url ? describeAddress(link.url) : link.page !== undefined ? `Go to page ${link.page + 1}` : 'Link')

/** The links of a page: followed with a click when reading, outlined and removable while the Edit tool is on. */
export function LinkLayer({ tabId, page, scale }: { tabId: string; page: number; scale: number }): React.JSX.Element | null {
  const styles = useStyles()
  const mode = useWorkspace((s) => s.views[tabId]?.mode ?? 'view')
  const panTool = useWorkspace((s) => s.views[tabId]?.panTool ?? false)
  const docId = useWorkspace((s) => s.documents[tabId]?.engineId)
  const rotated = useWorkspace((s) => s.documents[tabId]?.rotated[page] ?? false)
  const placing = usePlacement((s) => !!s.placing)
  const [links, setLinks] = useState<PageLink[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; index: number } | null>(null)
  useBlockPageScroll(!!menu)
  const editing = mode === 'edit'
  const active = (mode === 'view' || editing) && !panTool && !placing

  useEffect(() => {
    if (!active || docId === undefined) return
    let current = true
    loadLinks(docId, page).then(
      (result) => current && setLinks(result),
      () => current && setLinks([])
    )
    return () => {
      current = false
    }
  }, [active, docId, page])
  useEffect(() => setSelected(null), [docId, editing])

  if (!active || rotated || links.length === 0) return null

  const follow = (link: PageLink): void => {
    if (link.url) {
      if (OPENABLE.test(link.url)) window.open(link.url, '_blank')
      else useWorkspace.getState().notify('info', `Folio can’t open this kind of link: ${link.url}. Use Copy link address to open it elsewhere.`)
    } else if (link.page !== undefined) {
      useWorkspace.getState().scrollToPage(tabId, link.page)
    }
  }

  return (
    <div className={styles.layer}>
      {links.map((link, index) => {
        const linkW = link.rect.width * scale
        const linkH = link.rect.height * scale
        const compact = isCompactFrame(linkW, linkH) ? ' folio-sel-frame--compact' : ''
        return (
        <div
          key={index}
          className={`${styles.link} ${editing ? (selected === index ? `${styles.selected} folio-sel-frame${compact}` : `${styles.editing}${compact}`) : ''}`}
          title={describe(link)}
          role="link"
          aria-label={describe(link)}
          style={{ left: link.rect.x * scale, top: link.rect.y * scale, width: link.rect.width * scale, height: link.rect.height * scale }}
          onClick={() => (editing ? setSelected(index) : follow(link))}
          onContextMenu={(event) => {
            // The link's own menu, instead of the page's.
            event.preventDefault()
            event.stopPropagation()
            setMenu({ x: event.clientX, y: event.clientY, index })
          }}
        />
        )
      })}
      {menu && links[menu.index] && (
        <Menu
          open
          onOpenChange={(_event, data) => {
            if (!data.open) setMenu(null)
          }}
          positioning={pointMenu(menu.x, menu.y)}
        >
          <MenuPopover>
            <MenuList>
              {(() => {
                const link = links[menu.index]
                const location = link.url ?? `Page ${(link.page ?? 0) + 1}`
                const close = (run: () => void): (() => void) => () => {
                  setMenu(null)
                  run()
                }
                return (
                  <>
                    <MenuItem onClick={close(() => follow(link))}>{link.url ? (/^https?:/i.test(link.url) ? 'Open in browser' : 'Open link') : 'Go to page'}</MenuItem>
                    <MenuDivider />
                    <MenuItem onClick={close(() => void navigator.clipboard.writeText(location))}>Copy link address</MenuItem>
                    <MenuDivider />
                    <MenuItem onClick={close(() => void removeLinkFrom(tabId, page, link.rect))}>Remove link</MenuItem>
                    <MenuItem onClick={close(() => askForLink({ tabId, page, rect: link.rect, existing: { url: link.url, targetPage: link.page, style: link.style } }))}>Edit link…</MenuItem>
                  </>
                )
              })()}
            </MenuList>
          </MenuPopover>
        </Menu>
      )}
      {editing && selected !== null && links[selected] && (
        <Button
          className={styles.remove}
          size="small"
          appearance="outline"
          icon={<Delete16Regular />}
          style={{ left: links[selected].rect.x * scale, top: Math.max(0, links[selected].rect.y * scale - 28) }}
          onClick={() => {
            const link = links[selected]
            setSelected(null)
            void removeLinkFrom(tabId, page, link.rect)
          }}
        >
          Remove link
        </Button>
      )}
    </div>
  )
}
