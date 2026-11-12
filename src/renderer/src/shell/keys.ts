import type { KeyboardEvent } from 'react'

/**
 * Makes a clickable box (a card, a row) work from the keyboard: Enter or Space runs it.
 * Keys pressed on a button inside the box are left to that button.
 */
export const activate =
  (run: () => void) =>
  (event: KeyboardEvent): void => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      run()
    }
  }
