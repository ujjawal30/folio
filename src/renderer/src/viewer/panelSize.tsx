import { useCallback, useState } from 'react'
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components'
import { motion } from '../theme/tokens'

const useStyles = makeStyles({
  handle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '9px',
    zIndex: 6,
    cursor: 'col-resize',
    outlineStyle: 'none',
    touchAction: 'none',
    '::after': {
      content: '""',
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: '4px',
      width: '2px',
      backgroundColor: 'transparent',
      transitionProperty: 'background-color',
      transitionDuration: motion.fast
    },
    ':hover::after': { backgroundColor: tokens.colorBrandStroke1 },
    ':focus-visible::after': { backgroundColor: tokens.colorBrandStroke1 }
  },
  // The handle sits on the panel's inner edge, half over the neighbouring page area.
  onRight: { right: '-5px' },
  onLeft: { left: '-5px' },
  dragging: { '::after': { backgroundColor: tokens.colorBrandStroke1 } }
})

/**
 * A panel width that is remembered between runs (local storage) and kept within limits. Panels are the same
 * width in every document, so this is one value per panel, not one per tab.
 */
export function usePanelWidth(key: string, initial: number, min: number, max: number): [number, (width: number) => void] {
  const [width, setWidth] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(key))
      if (Number.isFinite(saved) && saved >= min && saved <= max) return saved
    } catch {
      // Falls back to the default.
    }
    return initial
  })
  const set = useCallback(
    (next: number) => {
      const clamped = Math.round(Math.min(max, Math.max(min, next)))
      setWidth(clamped)
      try {
        localStorage.setItem(key, String(clamped))
      } catch {
        // The width still applies for this session.
      }
    },
    [key, min, max]
  )
  return [width, set]
}

/**
 * The drag handle on the inner edge of a docked panel. Drag it, or focus it and use the arrow keys (Shift for bigger
 * steps). `side` is the edge of the panel the handle sits on: a left panel's handle is on its right.
 */
export function PanelResizer({
  side,
  width,
  min,
  max,
  onChange,
  label
}: {
  side: 'left' | 'right'
  width: number
  min: number
  max: number
  onChange: (width: number) => void
  label: string
}): React.JSX.Element {
  const styles = useStyles()
  const [dragging, setDragging] = useState(false)
  // Dragging a handle on the right edge to the right makes the panel wider; on the left edge it is the other way round.
  const sign = side === 'right' ? 1 : -1
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      className={mergeClasses(styles.handle, side === 'right' ? styles.onRight : styles.onLeft, dragging && styles.dragging)}
      onPointerDown={(event) => {
        event.preventDefault()
        const startX = event.clientX
        const startWidth = width
        setDragging(true)
        const move = (moveEvent: PointerEvent): void => onChange(startWidth + sign * (moveEvent.clientX - startX))
        const up = (): void => {
          setDragging(false)
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
      }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 48 : 16
        if (event.key === 'ArrowRight') onChange(width + sign * step)
        else if (event.key === 'ArrowLeft') onChange(width - sign * step)
        else return
        event.preventDefault()
      }}
    />
  )
}
