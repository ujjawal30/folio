import { useState } from 'react'
import { Button, makeStyles, mergeClasses, Popover, PopoverSurface, PopoverTrigger, ProgressBar, Spinner, Text, tokens, Tooltip } from '@fluentui/react-components'
import { CheckmarkCircle20Filled, Dismiss16Regular, DismissCircle20Regular, ErrorCircle20Filled, Pulse20Regular } from '@fluentui/react-icons'
import { formatSince } from '../home/format'
import { cancelJob, clearFinishedJobs, dismissJob, markActivitySeen, useActivity, type Job } from '../store/activity'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { elevation, radius } from '../theme/tokens'
import { EmptyState } from '../ui/index'

const useStyles = makeStyles({
  wrap: { position: 'relative', display: 'inline-flex' },
  badge: {
    position: 'absolute',
    top: '2px',
    right: '2px',
    minWidth: '14px',
    height: '14px',
    padding: '0 3px',
    boxSizing: 'border-box',
    borderRadius: radius.pill,
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    fontSize: '10px',
    lineHeight: '14px',
    textAlign: 'center',
    pointerEvents: 'none'
  },
  badgeBad: { backgroundColor: tokens.colorPaletteRedBackground3 },
  surface: { width: '380px', maxHeight: '440px', display: 'flex', flexDirection: 'column', padding: 0, boxShadow: elevation.raised, overflow: 'hidden' },
  head: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`, borderBottom: `1px solid ${surfaces.stroke}` },
  list: { overflowY: 'auto', display: 'flex', flexDirection: 'column' },
  row: { display: 'flex', gap: tokens.spacingHorizontalM, padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalM}`, borderBottom: `1px solid ${surfaces.stroke}`, ':last-child': { borderBottom: 'none' } },
  icon: { display: 'grid', placeItems: 'center', width: '24px', flexShrink: 0, paddingTop: '2px' },
  body: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, minWidth: 0, flex: 1 },
  title: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  muted: { color: tokens.colorNeutralForeground3 },
  actions: { display: 'flex', gap: tokens.spacingHorizontalXS, flexWrap: 'wrap' },
  ok: { color: tokens.colorStatusSuccessForeground1 },
  bad: { color: tokens.colorStatusDangerForeground1 },
  spin: { '& svg': { color: tokens.colorBrandForeground1 } }
})

function JobRow({ job }: { job: Job }): React.JSX.Element {
  const styles = useStyles()
  const tabOpen = useWorkspace((s) => !!job.tabId && s.tabs.some((tab) => tab.id === job.tabId))
  const setActiveTab = useWorkspace((s) => s.setActiveTab)
  const running = job.status === 'running'
  const line = running ? (job.detail ?? 'Working…') : (job.message ?? (job.status === 'done' ? 'Done' : ''))
  return (
    <div className={styles.row} data-job={job.id} data-status={job.status} role="listitem">
      <span className={styles.icon}>
        {running ? <Spinner size="tiny" /> : job.status === 'done' ? <CheckmarkCircle20Filled className={styles.ok} /> : job.status === 'failed' ? <ErrorCircle20Filled className={styles.bad} /> : <DismissCircle20Regular className={styles.muted} />}
      </span>
      <div className={styles.body}>
        <Text weight="semibold" className={styles.title}>
          {job.label}
        </Text>
        <Text size={200} className={mergeClasses(styles.muted, job.status === 'failed' && styles.bad)}>
          {line} {!running && `· ${formatSince(job.endedAt ?? job.startedAt)}`}
        </Text>
        {running && <ProgressBar thickness="medium" {...(job.progress !== null ? { value: job.progress } : {})} aria-label={job.label} />}
        <div className={styles.actions}>
          {running && job.canCancel && (
            <Button size="small" disabled={job.cancelRequested} onClick={() => cancelJob(job.id)}>
              Cancel
            </Button>
          )}
          {tabOpen && job.status !== 'failed' && (
            <Button size="small" appearance="subtle" onClick={() => job.tabId && setActiveTab(job.tabId)}>
              Show
            </Button>
          )}
          {job.path && job.status === 'done' && (
            <Button size="small" appearance="subtle" onClick={() => void window.api.revealInFolder(job.path!)}>
              Show in folder
            </Button>
          )}
        </div>
      </div>
      {!running && <Button size="small" appearance="subtle" icon={<Dismiss16Regular />} aria-label={`Dismiss ${job.label}`} onClick={() => dismissJob(job.id)} />}
    </div>
  )
}

/**
 * The Activity button of the title bar: a spinner while something is running, a dot (a number while
 * running, red if one failed) for what finished since you last looked, and the list of jobs in a popover. A job shows
 * its progress, can be cancelled where the work can stop, and when it is done offers to go to its result.
 */
export function ActivityButton(): React.JSX.Element {
  const styles = useStyles()
  const jobs = useActivity((s) => s.jobs)
  const unseen = useActivity((s) => s.unseen)
  const [open, setOpen] = useState(false)
  const running = jobs.filter((job) => job.status === 'running').length
  const failedUnseen = jobs.slice(0, unseen).some((job) => job.status === 'failed')
  const count = running > 0 ? running : unseen
  return (
    <Popover
      open={open}
      onOpenChange={(_event, data) => {
        setOpen(data.open)
        if (data.open) markActivitySeen()
      }}
      positioning="below-end"
    >
      <PopoverTrigger disableButtonEnhancement>
        <Tooltip content={running > 0 ? `${running} running` : 'Activity'} relationship="label">
          <span className={styles.wrap} data-activity-running={running} data-activity-unseen={unseen}>
            <Button className="no-drag" appearance="subtle" size="small" aria-label="Activity" icon={running > 0 ? <Spinner size="extra-tiny" /> : <Pulse20Regular />} />
            {count > 0 && <span className={mergeClasses(styles.badge, failedUnseen && running === 0 && styles.badgeBad)}>{count}</span>}
          </span>
        </Tooltip>
      </PopoverTrigger>
      <PopoverSurface className={styles.surface} aria-label="Activity" data-frame="activity">
        <div className={styles.head}>
          <Text weight="semibold">Activity</Text>
          <Button size="small" appearance="subtle" disabled={!jobs.some((job) => job.status !== 'running')} onClick={clearFinishedJobs}>
            Clear finished
          </Button>
        </div>
        {jobs.length === 0 ? (
          <EmptyState title="Nothing yet" description="Jobs that take a while, such as reading text, exporting, combining and printing, show here while they run and after." />
        ) : (
          <div className={styles.list} role="list">
            {jobs.map((job) => (
              <JobRow key={job.id} job={job} />
            ))}
          </div>
        )}
      </PopoverSurface>
    </Popover>
  )
}
