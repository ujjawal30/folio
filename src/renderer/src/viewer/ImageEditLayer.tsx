import { useEffect, useRef, useState } from 'react'
import { PDF_FORM_FIELD_TYPE } from '@embedpdf/models'
import { makeStyles, mergeClasses, Menu, MenuDivider, MenuItem, MenuList, MenuPopover, Text } from '@fluentui/react-components'
import { getEngine } from '../engine/pdfiumEngine'
import type { PageImage, PageRect } from '../engine/types'
import { addSignaturePicture, removeSignaturePicture } from '../store/fillsign'
import { editPicture, sameRect, useImageEdit } from '../store/imageedit'
import { useMarkup } from '../store/markup'
import { contentVersion, usePageContentVersion } from '../store/pageContent'
import { useWorkspace } from '../store/workspace'
import type { Frame } from './affine'
import { draggedFrame, GRIPS, turnBy, type Grip } from './frameDrag'
import { gripDisplay, Handle, handleAt, handleVariant, isCompactFrame, rotatedResizeCursor, RotateHandle, rotatePlacement } from './Handle'
import { pointMenu, useBlockPageScroll } from './pointMenu'
import { signaturesOf, useSignatures, type SavedSignature } from './signatures'

const useStyles = makeStyles({
  layer: { position: 'absolute', inset: 0, zIndex: 17, pointerEvents: 'none' },
  box: {
    position: 'absolute',
    pointerEvents: 'auto',
    boxSizing: 'border-box',
    cursor: 'pointer',
    borderRadius: '6px',
    ':hover': {
      boxShadow: `0 0 0 1px rgba(255, 255, 255, 0.7), inset 0 0 0 1px color-mix(in srgb, var(--colorBrandStroke1) 76%, transparent)`,
      backgroundColor: 'color-mix(in srgb, var(--colorBrandStroke1) 5%, transparent)'
    }
  },
  selected: {
    cursor: 'move',
    backgroundColor: 'color-mix(in srgb, var(--colorBrandStroke1) 6%, transparent)'
  }
})

// Pictures are read once per page and kept until the document is replaced (a new document id).
const cache = new Map<string, Promise<PageImage[]>>()
function loadImages(docId: number, page: number): Promise<PageImage[]> {
  const key = `${docId}:${page}:${contentVersion(docId, page)}`
  const hit = cache.get(key)
  if (hit) return hit
  const promise = getEngine().getPageImages(docId, page)
  promise.catch(() => cache.delete(key))
  cache.set(key, promise)
  if (cache.size > 100) cache.delete(cache.keys().next().value as string)
  return promise
}

/**
 * Shows each picture on a page as something to select, move, resize, turn or delete while the Edit tool is on. In normal viewing
 * (the Select tool) only what Fill & Sign put on the page, signatures and shapes, can be picked up this way.
 */
export function ImageEditLayer({ tabId, page, scale }: { tabId: string; page: number; scale: number }): React.JSX.Element | null {
  const styles = useStyles()
  const editing = useWorkspace((s) => s.views[tabId]?.mode === 'edit')
  const active = useWorkspace((s) => {
    const view = s.views[tabId]
    if (!view) return false
    return (['view', 'comment', 'fillsign'].includes(view.mode) && view.tool === 'select' && !view.panTool && !view.areaTool)
  })
  const docId = useWorkspace((s) => s.documents[tabId]?.engineId)
  const size = useWorkspace((s) => s.documents[tabId]?.pages[page])
  const rotated = useWorkspace((s) => s.documents[tabId]?.rotated[page] ?? false)
  const selected = useImageEdit((s) => (s.selected && s.selected.tabId === tabId && s.selected.page === page ? s.selected : null))
  const busy = useImageEdit((s) => s.busy)
  const [images, setImages] = useState<PageImage[]>([])
  // Pictures put onto the page in place (a signature) are read again.
  const version = usePageContentVersion(docId, page)
  // A signature inside a signature field belongs to the field: it is not picked up, moved, resized or turned (the field's own menu replaces or clears it).
  const fields = useMarkup((s) => s.docs[tabId]?.pages[page]?.widgets)
  const [drag, setDrag] = useState<{ grip: Grip; startX: number; startY: number; start: Frame; now: Frame; turn?: { cx: number; cy: number; from: number; gain: number } } | null>(null)
  const moved = useRef(false)
  const layerRef = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; image: PageImage } | null>(null)
  const savedSignatures = useSignatures((s) => s.signatures)
  const chosenSignature = useSignatures((s) => s.chosen)
  const openSignatureDialog = useSignatures((s) => s.openDialog)
  useBlockPageScroll(!!menu)

  useEffect(() => {
    if (!active || docId === undefined) return
    let current = true
    loadImages(docId, page).then(
      (result) => {
        if (!current) return
        setImages(result)
        // A picture that has just been added is selected for adjusting.
        const { pending } = useImageEdit.getState()
        if (pending && pending.tabId === tabId && pending.page === page) {
          const centre = (r: PageRect): { x: number; y: number } => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
          const wanted = centre(pending.rect)
          const match = pending.near
            ? result
                .filter((r) => r.tagged && Math.hypot(centre(r).x - wanted.x, centre(r).y - wanted.y) < 6)
                .sort((a, b) => Math.hypot(centre(a).x - wanted.x, centre(a).y - wanted.y) - Math.hypot(centre(b).x - wanted.x, centre(b).y - wanted.y))[0]
            : result.find((rect) => sameRect(rect, pending.rect, 3))
          if (match) useImageEdit.setState({ selected: { tabId, page, rect: match }, pending: null })
        }
      },
      () => current && setImages([])
    )
    return () => {
      current = false
    }
  }, [active, docId, page, tabId, version])

  // Leaving Edit mode puts the selection away.
  useEffect(() => {
    if (!active && useImageEdit.getState().selected?.tabId === tabId) useImageEdit.setState({ selected: null })
  }, [active, tabId])

  useEffect(() => {
    if (!selected) return
    const onDown = (event: PointerEvent): void => {
      if ((event.target as Element | null)?.closest('[data-image-box], [data-edit-panel]')) return
      useImageEdit.setState({ selected: null })
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return
      event.preventDefault()
      void editPicture(selected, null)
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [selected])

  if (!active || rotated || !size) return null

  const begin = (event: React.PointerEvent, rect: Frame, grip: Grip): void => {
    if (busy || event.button !== 0) return
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    moved.current = false
    useImageEdit.setState({ selected: { tabId, page, rect } })
    let turn: { cx: number; cy: number; from: number; gain: number } | undefined
    if (grip === 'rotate') {
      // Turning is about the picture's middle; it follows how far the pointer has gone round that point since the knob was grabbed,
      // more slowly the nearer the knob is to the middle.
      const bounds = layerRef.current?.getBoundingClientRect()
      if (bounds) {
        const cx = bounds.left + (rect.x + rect.width / 2) * scale
        const cy = bounds.top + (rect.y + rect.height / 2) * scale
        turn = { cx, cy, from: Math.atan2(event.clientY - cy, event.clientX - cx), gain: Math.min(1, Math.hypot(event.clientX - cx, event.clientY - cy) / 120) }
      }
    }
    setDrag({ grip, startX: event.clientX, startY: event.clientY, start: rect, now: rect, turn })
  }
  const move = (event: React.PointerEvent): void => {
    if (!drag) return
    const dx = (event.clientX - drag.startX) / scale
    const dy = (event.clientY - drag.startY) / scale
    if (Math.abs(dx) + Math.abs(dy) > 1) moved.current = true
    if (drag.grip === 'rotate' && drag.turn) {
      let sweep = ((Math.atan2(event.clientY - drag.turn.cy, event.clientX - drag.turn.cx) - drag.turn.from) * 180) / Math.PI
      if (sweep > 180) sweep -= 360
      else if (sweep < -180) sweep += 360
      let angle = (drag.start.angle ?? 0) + sweep * drag.turn.gain
      // Whole degrees; with Shift (or within 3° of one) in steps of 15°.
      const step = Math.round(angle / 15) * 15
      angle = event.shiftKey || Math.abs(angle - step) < 3 ? step : Math.round(angle)
      angle = ((((angle + 180) % 360) + 360) % 360) - 180
      setDrag({ ...drag, now: { ...drag.start, angle } })
      return
    }
    setDrag({ ...drag, now: draggedFrame(drag.grip, drag.start, dx, dy, size.width, size.height, true) })
  }
  const end = (): void => {
    if (!drag) return
    const finished = drag
    setDrag(null)
    const turned = Math.abs((finished.now.angle ?? 0) - (finished.start.angle ?? 0)) > 0.05
    if (moved.current && (turned || !sameRect(finished.start, finished.now, 0.5))) {
      // The box stays where it was dropped while the engine follows; without this it would spring back to where it was, and the
      // selection would let go of it, until the page had been read again.
      setImages((current) => current.map((entry) => (sameRect(entry, finished.start, 0.5) ? { ...entry, ...finished.now } : entry)))
      useImageEdit.setState({ selected: { tabId, page, rect: finished.now } })
      void editPicture({ tabId, page, rect: finished.start }, finished.now)
    }
  }
  // A signature put down by Fill & Sign: swap it for another saved one (kept in the same place) or take it off.
  const replaceWith = async (image: PageImage, signature: SavedSignature): Promise<void> => {
    const ratio = signature.width / signature.height
    const height = Math.min(image.height, image.width / ratio)
    const width = height * ratio
    const box = { x: image.x + (image.width - width) / 2, y: image.y + (image.height - height) / 2, width, height }
    if (await removeSignaturePicture(tabId, page, image)) await addSignaturePicture(tabId, page, box, signature.dataUrl)
  }

  return (
    <div className={styles.layer} ref={layerRef}>
      {images
        .filter((image) => editing || image.tagged)
        .filter((image) => {
          if (!image.tagged || image.shape) return true
          const x = image.x + image.width / 2
          const y = image.y + image.height / 2
          return !(fields ?? []).some((field) => field.field.type === PDF_FORM_FIELD_TYPE.SIGNATURE && x >= field.rect.origin.x && x <= field.rect.origin.x + field.rect.size.width && y >= field.rect.origin.y && y <= field.rect.origin.y + field.rect.size.height)
        })
        .map((image, index) => {
        const isSelected = !!selected && sameRect(selected.rect, image)
        const rect: Frame = isSelected && drag ? drag.now : image
        const turned = rect.angle ?? 0
        // A thin line gets a box big enough to point at.
        const wide = Math.max(rect.width * scale, 14)
        const high = Math.max(rect.height * scale, 14)
        const bottomY = rect.y + rect.height / 2 + turnBy(0, rect.height / 2, turned)[1]
        const placement = rotatePlacement(bottomY, size.height, scale)
        return (
          <div
            key={index}
            data-image-box
            className={mergeClasses(styles.box, editing && !isSelected && 'folio-sel-rest', isSelected && styles.selected, isSelected && 'folio-sel-frame', isCompactFrame(wide, high) && 'folio-sel-frame--compact')}
            title={editing ? 'Click to select this image' : 'Click to select, or drag to move'}
            style={{ left: rect.x * scale - (wide - rect.width * scale) / 2, top: rect.y * scale - (high - rect.height * scale) / 2, width: wide, height: high, ...(turned !== 0 ? { transform: `rotate(${turned}deg)` } : {}) }}
            onContextMenu={(event) => {
              if (!image.tagged || image.shape) return
              event.preventDefault()
              event.stopPropagation()
              useImageEdit.setState({ selected: { tabId, page, rect: image } })
              setMenu({ x: event.clientX, y: event.clientY, image })
            }}
            onPointerDown={(event) => begin(event, image, 'move')}
            onPointerMove={move}
            onPointerUp={end}
          >
            {isSelected && !image.shape && (
              <RotateHandle
                data-image-box
                placement={placement}
                angle={turned}
                dragging={drag?.grip === 'rotate'}
                onPointerDown={(event) => begin(event, image, 'rotate')}
                onPointerMove={(event) => {
                  event.stopPropagation()
                  move(event)
                }}
                onPointerUp={(event) => {
                  event.stopPropagation()
                  end()
                }}
              />
            )}
            {isSelected &&
              GRIPS.filter((item) => item.grip.length === 2).map((item) => {
                const display = gripDisplay(item.grip, wide, high)
                if (!display.visible) return null
                return (
                  <Handle
                    key={item.grip}
                    data-image-box
                    variant={handleVariant(item.grip)}
                    compact={display.compact}
                    dragging={drag?.grip === item.grip}
                    cursor={rotatedResizeCursor(item.grip, turned)}
                    style={handleAt(item.x, item.y)}
                    onPointerDown={(event) => begin(event, image, item.grip)}
                    onPointerMove={(event) => {
                      event.stopPropagation()
                      move(event)
                    }}
                    onPointerUp={(event) => {
                      event.stopPropagation()
                      end()
                    }}
                  />
                )
              })}
          </div>
        )
      })}
      {menu && (
        <Menu
          open
          onOpenChange={(_event, data) => {
            if (!data.open) setMenu(null)
          }}
          positioning={pointMenu(menu.x, menu.y)}
        >
          <MenuPopover>
            <MenuList>
              <Text style={{ display: 'block', padding: '4px 12px' }} size={200}>
                Replace with
              </Text>
              {signaturesOf(savedSignatures, chosenSignature, 'signature').map((signature, signatureIndex) => (
                <MenuItem
                  key={signature.id}
                  onClick={() => {
                    setMenu(null)
                    void replaceWith(menu.image, signature)
                  }}
                >
                  <img src={signature.dataUrl} alt={`Saved signature ${signatureIndex + 1}`} style={{ display: 'block', height: 28, maxWidth: 160, objectFit: 'contain', background: '#ffffff', padding: 2, borderRadius: 2 }} />
                </MenuItem>
              ))}
              <MenuItem
                onClick={() => {
                  setMenu(null)
                  openSignatureDialog(true, 'signature')
                }}
              >
                Create signature…
              </MenuItem>
              <MenuDivider />
              <MenuItem
                onClick={() => {
                  setMenu(null)
                  void editPicture({ tabId, page, rect: menu.image }, null)
                }}
              >
                Remove signature
              </MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
      )}
    </div>
  )
}
