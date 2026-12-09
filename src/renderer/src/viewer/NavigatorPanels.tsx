import { Button, makeStyles, mergeClasses, Text, tokens } from '@fluentui/react-components'
import { Search20Regular, ShieldCheckmark20Regular, ShieldError20Regular, ShieldQuestion20Regular } from '@fluentui/react-icons'
import type { SignatureReport } from '@shared/ipc'
import { goToMatch, openSearch } from '../store/actions'
import { showSignatureDetails, useSignatures } from '../store/signing'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { radius } from '../theme/tokens'
import { EmptyState, PanelHeader } from '../ui/index'

const useStyles = makeStyles({
  panel: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' },
  scroll: { flex: 1, minHeight: 0, overflowY: 'auto', padding: tokens.spacingVerticalS },
  group: { display: 'block', padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalXXS}`, color: tokens.colorNeutralForeground3 },
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    border: 'none',
    borderRadius: radius.control,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  rowCurrent: { backgroundColor: surfaces.selected },
  muted: { color: tokens.colorNeutralForeground3 },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    margin: `0 0 ${tokens.spacingVerticalS}`,
    padding: tokens.spacingHorizontalM,
    borderRadius: radius.card,
    border: `1px solid ${surfaces.stroke}`,
    backgroundColor: surfaces.card
  },
  cardHead: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS },
  ok: { color: tokens.colorStatusSuccessForeground1 },
  warn: { color: tokens.colorStatusWarningForeground1 },
  bad: { color: tokens.colorStatusDangerForeground1 },
  actions: { display: 'flex', justifyContent: 'flex-end' }
})

/** The matches of the current search in this document, by page, with the current one marked. Click one to go to it. */
export function SearchResultsPanel({ tabId, onClose }: { tabId: string; onClose: () => void }): React.JSX.Element {
  const styles = useStyles()
  const search = useWorkspace((s) => s.views[tabId]?.search)
  const matches = search?.matches ?? []

  // Number each match within its page ("Match 2 on this page") while keeping its place in the whole list.
  const rows: { index: number; page: number; nth: number }[] = []
  const seen = new Map<number, number>()
  matches.forEach((match, index) => {
    const nth = (seen.get(match.page) ?? 0) + 1
    seen.set(match.page, nth)
    rows.push({ index, page: match.page, nth })
  })

  return (
    <div className={styles.panel} aria-label="Search results">
      <PanelHeader title="Search results" icon={<Search20Regular />} onClose={onClose} />
      {!search?.query ? (
        <EmptyState
          icon={<Search20Regular />}
          title="Search this document"
          description="Type in the Find box to see every match here, grouped by page."
          actions={
            <Button appearance="primary" size="small" onClick={() => openSearch(tabId)}>
              Find in document
            </Button>
          }
        />
      ) : (
        <div className={styles.scroll} role="listbox" aria-label={`${matches.length} ${matches.length === 1 ? 'match' : 'matches'} for ${search.query}`}>
          <Text size={200} className={styles.muted}>
            {search.running ? 'Searching…' : matches.length === 0 ? `No matches for “${search.query}”` : `${matches.length}${search.truncated ? '+' : ''} ${matches.length === 1 && !search.truncated ? 'match' : 'matches'} for “${search.query}”`}
          </Text>
          {rows.map((row, position) => (
            <div key={row.index}>
              {(position === 0 || rows[position - 1].page !== row.page) && (
                <Text size={200} weight="semibold" className={styles.group}>
                  Page {row.page + 1}
                </Text>
              )}
              <button type="button" role="option" aria-selected={row.index === search.current} className={mergeClasses(styles.row, row.index === search.current && styles.rowCurrent)} onClick={() => goToMatch(tabId, row.index)}>
                <span>Match {row.nth}</span>
                <span className={styles.muted}>{row.index + 1}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const when = (iso: string | null): string => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'an unknown time')

function statusOf(report: SignatureReport): { kind: 'ok' | 'warn' | 'bad'; label: string } {
  if (report.status === 'invalid' || report.status === 'modified') return { kind: 'bad', label: report.status === 'modified' ? 'Changed since signing' : 'Invalid' }
  if (report.status === 'unsupported') return { kind: 'warn', label: 'Couldn’t be verified' }
  if (report.trust.state !== 'trusted') return { kind: 'warn', label: 'Signer isn’t trusted yet' }
  return { kind: 'ok', label: 'Valid, signer trusted' }
}

/** The digital signatures this document carries, each with whether it still holds and whether the signer is trusted. */
export function SignaturesPanel({ tabId, onClose }: { tabId: string; onClose: () => void }): React.JSX.Element {
  const styles = useStyles()
  const reports = useSignatures((s) => s.reports[tabId]) ?? []
  return (
    <div className={styles.panel} aria-label="Signatures">
      <PanelHeader title="Signatures" icon={<ShieldCheckmark20Regular />} onClose={onClose} />
      {reports.length === 0 ? (
        <EmptyState icon={<ShieldQuestion20Regular />} title="No digital signatures" description="Signatures you add, or that come with a document, appear here." />
      ) : (
        <div className={styles.scroll}>
          {reports.map((report) => {
            const status = statusOf(report)
            const Icon = status.kind === 'bad' ? ShieldError20Regular : status.kind === 'ok' ? ShieldCheckmark20Regular : ShieldQuestion20Regular
            return (
              <div key={`${report.fieldName}-${report.fieldObjectId}`} className={styles.card}>
                <div className={styles.cardHead}>
                  <span className={styles[status.kind]} style={{ display: 'inline-grid' }}>
                    <Icon />
                  </span>
                  <Text weight="semibold">{report.signer || 'Unknown signer'}</Text>
                </div>
                <Text size={200} className={styles[status.kind]}>
                  {status.label}
                </Text>
                <Text size={200} className={styles.muted}>
                  {report.signedAt ? `Signed ${when(report.signedAt)}` : 'Signing time unknown'}
                  {report.reason ? ` · ${report.reason}` : ''}
                </Text>
                <div className={styles.actions}>
                  <Button size="small" appearance="subtle" onClick={() => showSignatureDetails(tabId)}>
                    Details
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
