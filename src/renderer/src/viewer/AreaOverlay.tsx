import { useRef, useState } from 'react'
import { makeStyles, tokens } from '@fluentui/react-components'

const useStyles = makeStyles({
  overlay: { position: 'absolute', inset: 0, zIndex: 15, cursor: 'crosshair' },
  box: {
    position: 'absolute',
    border: `2px dashed ${tokens.colorBrandStroke1}`,
    backgroundColor: 'color-mix(in srgb, var(--colorBrandBackground) 18%, transparent)',
    pointerEvents: 'none'
  }
})

export interface Area {
  x: number
  y: number
  width: number
  height: number
}

/** A layer over the pages on which dragging draws a rectangle; `onDone` gets it in the layer's own pixels (a bare click is a tiny one). */
export function AreaOverlay({ onDone }: { onDone(area: Area): void }): React.JSX.Element {
  const styles = useStyles()
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<Area | null>(null)

  const start = (event: React.MouseEvent): void => {
    const el = ref.current
    if (!el || event.button !== 0) return
    event.preventDefault()
    const bounds = el.getBoundingClientRect()
    const origin = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
    const areaTo = (clientX: number, clientY: number): Area => {
      const x = clientX - bounds.left
      const y = clientY - bounds.top
      return { x: Math.min(origin.x, x), y: Math.min(origin.y, y), width: Math.abs(x - origin.x), height: Math.abs(y - origin.y) }
    }
    const move = (e: MouseEvent): void => setBox(areaTo(e.clientX, e.clientY))
    const stop = (e: MouseEvent): void => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', stop)
      setBox(null)
      onDone(areaTo(e.clientX, e.clientY))
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', stop)
  }

  return (
    <div ref={ref} className={styles.overlay} onMouseDown={start}>
      {box && <div className={styles.box} style={{ left: box.x, top: box.y, width: box.width, height: box.height }} />}
    </div>
  )
}
