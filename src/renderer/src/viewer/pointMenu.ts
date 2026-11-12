import { useEffect } from 'react'
import type { PositioningProps } from '@fluentui/react-components'

/**
 * Where a right-click menu opens: at the pointer, flipped above it when there is no room below, kept inside the window,
 * and scrollable when it is taller than the window (so it is never cut off).
 */
export function pointMenu(x: number, y: number): PositioningProps {
  return {
    target: { getBoundingClientRect: () => new DOMRect(x, y, 0, 0) },
    position: 'below',
    align: 'start',
    fallbackPositions: ['above', 'after', 'before'],
    autoSize: 'height',
    overflowBoundary: typeof document === 'undefined' ? undefined : document.body,
    overflowBoundaryPadding: 8
  }
}

/** While a right-click menu is open the page behind it does not scroll (the menu's own list still can). */
export function useBlockPageScroll(open = true): void {
  useEffect(() => {
    if (!open) return
    const stop = (event: Event): void => {
      if ((event.target as Element | null)?.closest?.('[role="menu"]')) return
      event.preventDefault()
    }
    window.addEventListener('wheel', stop, { capture: true, passive: false })
    window.addEventListener('touchmove', stop, { capture: true, passive: false })
    return () => {
      window.removeEventListener('wheel', stop, { capture: true })
      window.removeEventListener('touchmove', stop, { capture: true })
    }
  }, [open])
}
