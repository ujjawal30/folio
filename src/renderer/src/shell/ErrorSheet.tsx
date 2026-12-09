import { useState } from 'react'
import { Button, makeStyles, Text, tokens } from '@fluentui/react-components'
import { ErrorCircle24Filled } from '@fluentui/react-icons'
import { closeError, useErrorSheet } from '../store/errors'
import { surfaces } from '../theme/surfaces'
import { radius } from '../theme/tokens'
import { Sheet } from '../ui/index'

const useStyles = makeStyles({
  head: { display: 'flex', gap: tokens.spacingHorizontalM, alignItems: 'flex-start' },
  icon: { color: tokens.colorStatusDangerForeground1, flexShrink: 0 },
  detail: {
    margin: 0,
    marginTop: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalM,
    maxHeight: '160px',
    overflow: 'auto',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    backgroundColor: surfaces.canvas,
    borderRadius: radius.control
  },
  more: { marginTop: tokens.spacingVerticalS }
})

/**
 * What a failure that blocks the work looks like: a failed save or open. A toast would be gone before the reader
 * could act on it, so this names the likely reason, keeps the raw message under "Details" (with Copy), and offers
 * the ways on (Retry, Save a copy) instead of just Close.
 */
export function ErrorSheet(): React.JSX.Element {
  const styles = useStyles()
  const report = useErrorSheet((s) => s.report)
  const [showDetail, setShowDetail] = useState(false)
  const close = (): void => {
    setShowDetail(false)
    closeError()
  }
  const [primary, ...others] = report?.actions ?? []
  return (
    <Sheet
      open={report !== null}
      onClose={close}
      title={report?.title ?? 'That didn’t work'}
      size="sm"
      actions={
        <>
          {primary && (
            <Button
              appearance="primary"
              onClick={() => {
                close()
                primary.run()
              }}
            >
              {primary.label}
            </Button>
          )}
          {others.map((action) => (
            <Button
              key={action.label}
              onClick={() => {
                close()
                action.run()
              }}
            >
              {action.label}
            </Button>
          ))}
          <Button appearance={primary ? 'subtle' : 'primary'} onClick={close}>
            Close
          </Button>
        </>
      }
    >
      <div className={styles.head} data-frame="error-sheet">
        <ErrorCircle24Filled className={styles.icon} />
        <Text>{report?.summary}</Text>
      </div>
      <div className={styles.more}>
        <Button size="small" appearance="transparent" onClick={() => setShowDetail((value) => !value)} aria-expanded={showDetail}>
          {showDetail ? 'Hide details' : 'Show details'}
        </Button>
        {showDetail && report && (
          <>
            <pre className={styles.detail}>{report.detail}</pre>
            <Button size="small" appearance="subtle" onClick={() => void navigator.clipboard.writeText(`${report.title}\n${report.detail}`)}>
              Copy details
            </Button>
          </>
        )}
      </div>
    </Sheet>
  )
}
