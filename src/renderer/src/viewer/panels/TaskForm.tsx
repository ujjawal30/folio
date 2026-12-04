import { makeStyles, ProgressBar, tokens } from '@fluentui/react-components'
import { ApplyBar, InfoBar, type InfoIntent } from '../../ui/index'
import { density } from '../../theme/tokens'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  notices: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, padding: `0 ${density.pad} ${tokens.spacingVerticalM}` },
  progress: { padding: `0 ${density.pad} ${tokens.spacingVerticalM}` }
})

export interface TaskNotice {
  intent: InfoIntent
  text: React.ReactNode
}

/**
 * The template every task form (a form that does something to the document and then ends) is built on: its sections, then
 * what the last run said (an error, a result), then one footer with the one primary button that does the work. A form that has
 * nothing to apply (it only arms a tool) leaves `onApply` out and has no footer.
 */
export function TaskForm({
  children,
  applyLabel,
  onApply,
  disabled,
  busy,
  extra,
  notices,
  progress
}: {
  children: React.ReactNode
  applyLabel?: string
  onApply?: () => void
  disabled?: boolean
  busy?: boolean
  /** A secondary action at the left of the footer. */
  extra?: React.ReactNode
  notices?: (TaskNotice | null | false | undefined)[]
  /** 0 to 1 while a long run is under way. */
  progress?: number | null
}): React.JSX.Element {
  const styles = useStyles()
  const shown = (notices ?? []).filter((notice): notice is TaskNotice => !!notice)
  return (
    <div className={styles.root} data-task-form>
      {children}
      {progress !== null && progress !== undefined && (
        <div className={styles.progress}>
          <ProgressBar value={progress} />
        </div>
      )}
      {shown.length > 0 && (
        <div className={styles.notices}>
          {shown.map((notice, index) => (
            <InfoBar key={index} intent={notice.intent}>
              {notice.text}
            </InfoBar>
          ))}
        </div>
      )}
      {onApply && <ApplyBar applyLabel={applyLabel} onApply={onApply} disabled={disabled} busy={busy} extra={extra} />}
    </div>
  )
}
