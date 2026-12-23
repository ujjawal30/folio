import { create } from 'zustand'
import type { PageObject, TextBlock } from '../engine/types'
import { transformSelection } from '../store/objectedit'
import { frameTransform, type Frame } from './affine'
import { draggedFrame, type Grip } from './frameDrag'

// Dragging the selection's frame (to move it, resize it or turn a picture), from either layer: the shapes' layer (its surface and
// handles) or the text's (a selected block is on top of the frame). The frame follows the pointer, and one change is written on release.

interface Live {
  tabId: string | null
  page: number
  now: Frame | null
  grip: Grip | null
}

export const useGroupLive = create<Live>(() => ({ tabId: null, page: 0, now: null, grip: null }))

export interface GestureSetup {
  tabId: string
  page: number
  scale: number
  grip: Grip
  /** Where the pointer went down. */
  startX: number
  startY: number
  start: Frame
  objects: PageObject[]
  blocks: TextBlock[]
  pageSize: { width: number; height: number }
  /** A single picture keeps its proportions at the corners; otherwise Shift does. */
  keepRatio: boolean
  /** For turning: the middle of the picture on the screen. */
  centre?: { x: number; y: number }
  /** Called instead of changing anything when the pointer was released without having moved. */
  onClick?: () => void
}

/** Starts following the pointer for a drag that has just begun. */
export function startGesture(setup: GestureSetup): void {
  const { tabId, page, scale, grip, start } = setup
  const from = setup.centre ? Math.atan2(setup.startY - setup.centre.y, setup.startX - setup.centre.x) : 0
  const gain = setup.centre ? Math.min(1, Math.hypot(setup.startX - setup.centre.x, setup.startY - setup.centre.y) / 120) : 1
  let moved = false
  let now: Frame | null = null

  const onMove = (event: PointerEvent): void => {
    const dx = (event.clientX - setup.startX) / scale
    const dy = (event.clientY - setup.startY) / scale
    if (Math.abs(dx) + Math.abs(dy) > 1) moved = true
    if (!moved) return
    if (grip === 'rotate' && setup.centre) {
      let sweep = ((Math.atan2(event.clientY - setup.centre.y, event.clientX - setup.centre.x) - from) * 180) / Math.PI
      if (sweep > 180) sweep -= 360
      else if (sweep < -180) sweep += 360
      let angle = (start.angle ?? 0) + sweep * gain
      // Whole degrees; with Shift (or within 3° of one) in steps of 15°.
      const step = Math.round(angle / 15) * 15
      angle = event.shiftKey || Math.abs(angle - step) < 3 ? step : Math.round(angle)
      angle = ((((angle + 180) % 360) + 360) % 360) - 180
      now = { ...start, angle }
    } else {
      now = draggedFrame(grip, start, dx, dy, setup.pageSize.width, setup.pageSize.height, setup.keepRatio || event.shiftKey)
    }
    useGroupLive.setState({ tabId, page, now, grip })
  }

  const finish = (apply: boolean): void => {
    document.removeEventListener('pointermove', onMove, true)
    document.removeEventListener('pointerup', onUp, true)
    document.removeEventListener('pointercancel', onCancel, true)
    useGroupLive.setState({ tabId: null, now: null, grip: null })
    if (!apply) return
    if (!moved || !now) {
      setup.onClick?.()
      return
    }
    const turned = Math.abs((now.angle ?? 0) - (start.angle ?? 0)) > 0.05
    const same = Math.abs(now.x - start.x) < 0.1 && Math.abs(now.y - start.y) < 0.1 && Math.abs(now.width - start.width) < 0.1 && Math.abs(now.height - start.height) < 0.1
    if (same && !turned) return
    const label = grip === 'move' ? 'Move selection' : grip === 'rotate' ? 'Rotate selection' : 'Resize selection'
    void transformSelection(tabId, page, setup.objects, setup.blocks, frameTransform(start, now), label)
  }
  const onUp = (): void => finish(true)
  const onCancel = (): void => finish(false)

  document.addEventListener('pointermove', onMove, true)
  document.addEventListener('pointerup', onUp, true)
  document.addEventListener('pointercancel', onCancel, true)
}
