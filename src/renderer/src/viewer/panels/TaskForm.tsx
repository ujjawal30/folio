import { makeStyles, ProgressBar, tokens } from '@fluentui/react-components'
import { ApplyBar, InfoBar, PanelContext, type InfoIntent } from '../../ui/index'
import { useWorkspace } from '../../store/workspace'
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
  summary,
  disabledReason,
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
  /** One line under the sections on what the button will do, and why it is disabled when it is (see ApplyBar). */
  summary?: string
  disabledReason?: string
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
      {onApply && <ApplyBar applyLabel={applyLabel} onApply={onApply} disabled={disabled} busy={busy} extra={extra} summary={summary} disabledReason={disabledReason} />}
    </div>
  )
}

/** "3 pages", "1 page". */
export const plural = (count: number, one: string): string => `${count} ${count === 1 ? one : `${one}s`}`

/** What a form applies to, first thing in it: the file and its page count. */
export function AppliesTo({ tabId }: { tabId: string }): React.JSX.Element | null {
  const info = useWorkspace((s) => s.documents[tabId])
  if (!info) return null
  return <PanelContext title={info.name} detail={plural(info.pageCount, 'page')} label="Applies to" />
}
