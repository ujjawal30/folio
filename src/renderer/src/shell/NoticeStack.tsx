import {
  Button,
  makeStyles,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  tokens
} from '@fluentui/react-components'
import { Dismiss16Regular } from '@fluentui/react-icons'
import { useWorkspace } from '../store/workspace'

const useStyles = makeStyles({
  stack: {
    position: 'fixed',
    right: tokens.spacingHorizontalL,
    bottom: tokens.spacingVerticalL,
    zIndex: 1000,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    width: 'min(420px, calc(100vw - 32px))'
  },
  bar: { boxShadow: tokens.shadow16 }
})

export function NoticeStack(): React.JSX.Element {
  const styles = useStyles()
  const notices = useWorkspace((s) => s.notices)
  const dismiss = useWorkspace((s) => s.dismissNotice)

  return (
    <div className={styles.stack} aria-live="polite">
      {notices.map((notice) => (
        <MessageBar key={notice.id} className={styles.bar} intent={notice.intent}>
          <MessageBarBody>{notice.text}</MessageBarBody>
          <MessageBarActions
            containerAction={
              <Button
                appearance="transparent"
                size="small"
                aria-label="Dismiss"
                icon={<Dismiss16Regular />}
                onClick={() => dismiss(notice.id)}
              />
            }
          >
            {notice.action && (
              <Button
                size="small"
                onClick={() => {
                  const { run } = notice.action!
                  dismiss(notice.id)
                  run()
                }}
              >
                {notice.action.label}
              </Button>
            )}
          </MessageBarActions>
        </MessageBar>
      ))}
    </div>
  )
}
