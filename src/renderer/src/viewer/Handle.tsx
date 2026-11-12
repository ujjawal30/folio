import { tokens } from '@fluentui/react-components'

/** The size of every resize handle in the app, so that boxes, pictures, fields and text blocks look alike. */
export const HANDLE_SIZE = 10

/** Where a handle sits on a box: `x` and `y` are 0 to 1 across it. Use as the handle's `left` and `top`. */
export const handleAt = (x: number, y: number): { left: string; top: string } => ({
  left: `calc(${x * 100}% - ${HANDLE_SIZE / 2}px)`,
  top: `calc(${y * 100}% - ${HANDLE_SIZE / 2}px)`
})

/** The one look of a handle (a square; a circle for the rotate knob). */
export function Handle({
  cursor,
  round,
  style,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { cursor: string; round?: boolean; 'data-text-editor'?: boolean | string }): React.JSX.Element {
  return (
    <div
      {...rest}
      style={{
        position: 'absolute',
        boxSizing: 'border-box',
        width: HANDLE_SIZE,
        height: HANDLE_SIZE,
        backgroundColor: '#ffffff',
        border: `2px solid ${tokens.colorBrandStroke1}`,
        borderRadius: round ? '50%' : 2,
        touchAction: 'none',
        pointerEvents: 'auto',
        zIndex: 26,
        cursor,
        ...style
      }}
    />
  )
}
