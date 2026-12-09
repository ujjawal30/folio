import { useEffect, useState } from 'react'
import { makeStyles, ProgressBar, Spinner, Text, tokens } from '@fluentui/react-components'
import { useWorkspace } from '../store/workspace'

/** A quick open finishes before this and shows nothing, so the indicator does not flash. */
const SHOW_AFTER_MS = 150

const useStyles = makeStyles({
  bar: { position: 'fixed', top: 0, left: 0, right: 0, zIndex: 1100, pointerEvents: 'none' },
  chip: {
    position: 'fixed',
    top: '56px',
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 1100,
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    maxWidth: 'min(480px, calc(100vw - 32px))',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    boxShadow: tokens.shadow16,
    pointerEvents: 'none'
  },
  name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
})

/** "Opening <file>…": shown while a PDF is read and loaded, which can take a moment for a large file or a slow drive. */
export function OpeningIndicator(): React.JSX.Element | null {
  const styles = useStyles()
  const opening = useWorkspace((s) => s.opening)
  const files = opening.filter((file) => !file.paused)
  const active = files.length > 0
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!active) {
      setVisible(false)
      return
    }
    const timer = setTimeout(() => setVisible(true), SHOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [active])

  if (!active || !visible) return null
  const label = files.length === 1 ? `Opening ${files[0].name}…` : `Opening ${files.length} files…`
  return (
    <>
      <ProgressBar className={styles.bar} thickness="medium" aria-label={label} />
      <div className={styles.chip} role="status" aria-live="polite">
        <Spinner size="tiny" />
        <Text className={styles.name}>{label}</Text>
      </div>
    </>
  )
}
