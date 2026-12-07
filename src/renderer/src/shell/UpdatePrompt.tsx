import { Button, makeStyles, mergeClasses, Spinner, Text, tokens, Tooltip } from '@fluentui/react-components'
import { ArrowDownload16Regular } from '@fluentui/react-icons'
import { useSettings } from '../store/preferences'
import { closeUpdateSheet, openUpdateSheet, restartToUpdate, useUpdates } from '../store/updates'
import { surfaces } from '../theme/surfaces'
import { radius } from '../theme/tokens'
import { Sheet } from '../ui/index'

const useStyles = makeStyles({
  // The icon sits in a 20px box around a 16px glyph that has about 3px of empty space of its own, so with equal
  // padding the arrow looks about 5px further from the left edge than the text is from the right.
  button: { paddingLeft: `calc(${tokens.spacingHorizontalS} - 5px)` },
  notes: {
    marginTop: tokens.spacingVerticalM,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    maxHeight: '220px',
    overflowY: 'auto',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    border: `1px solid ${surfaces.stroke}`,
    borderRadius: radius.control
  },
  muted: { color: tokens.colorNeutralForeground3 },
  gap: { marginTop: tokens.spacingVerticalS }
})

/**
 * The title bar's "Update" button. It shows only once a new version is downloaded and waiting for a restart, and
 * stays until the user restarts (or quits, which installs it).
 */
export function UpdateButton(): React.JSX.Element | null {
  const styles = useStyles()
  const status = useUpdates((s) => s.status)
  if (status?.phase !== 'ready') return null
  return (
    <Tooltip content={`Folio ${status?.version ?? ''} is ready. Restart to install it.`} relationship="description">
      <Button
        className={mergeClasses('no-drag', styles.button)}
        appearance="primary"
        size="small"
        icon={<ArrowDownload16Regular />}
        aria-label={`Update ready: restart to install Folio ${status?.version ?? ''}`.trim()}
        data-update-button
        onClick={openUpdateSheet}
      >
        Update
      </Button>
    </Tooltip>
  )
}

/** "Update ready": restart now or later. Later still installs the update when the app is next closed. */
export function UpdateDialog(): React.JSX.Element {
  const styles = useStyles()
  const status = useUpdates((s) => s.status)
  const open = useUpdates((s) => s.sheetOpen)
  const restarting = useUpdates((s) => s.restarting)
  const restoreSession = useSettings((s) => s.settings.restoreSession)
  const version = status?.version ?? ''

  return (
    <Sheet
      open={open && status?.phase === 'ready'}
      onClose={closeUpdateSheet}
      title="Update ready"
      size="sm"
      actions={
        <>
          <Button appearance="primary" disabled={restarting} icon={restarting ? <Spinner size="extra-tiny" /> : undefined} onClick={() => void restartToUpdate()} data-update-restart>
            Restart now
          </Button>
          <Button appearance="subtle" onClick={closeUpdateSheet} data-update-later>
            Later
          </Button>
        </>
      }
    >
      <Text block>
        Folio {version} has been downloaded. Restart Folio to finish installing it.
      </Text>
      <Text block size={200} className={`${styles.muted} ${styles.gap}`}>
        You are using {status?.current}. If you choose Later, the update installs when you close Folio.
        {restoreSession ? ' Your open files reopen after the restart.' : ''} If a file has unsaved changes you are asked about it first.
      </Text>
      {status?.notes && (
        <>
          <Text block weight="semibold" className={styles.gap}>
            What&apos;s new
          </Text>
          <div className={styles.notes} data-update-notes>
            <Text size={200}>{status.notes}</Text>
          </div>
        </>
      )}
    </Sheet>
  )
}
