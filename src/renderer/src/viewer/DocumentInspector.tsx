import { Button, makeStyles, Text, tokens } from '@fluentui/react-components'
import { Checkmark16Regular, Dismiss16Regular, LockClosed16Filled } from '@fluentui/react-icons'
import { runCommand } from '../commands/registry'
import { formatBytes, formatPdfDate, pageSizeLabel } from '../shell/DocumentProperties'
import { showProperties } from '../store/actions'
import { documentHasFields, useMarkup } from '../store/markup'
import { isRestricted, PERMISSION_CHOICES } from '../store/permissions'
import { copyTabPath, revealTabFile } from '../store/tabs'
import { showSignatureDetails, useSignatures } from '../store/signing'
import { useWorkspace } from '../store/workspace'
import { FormSection, PanelHeader } from '../ui/index'
import { describeSignatures } from './SignatureBar'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' },
  rows: { display: 'grid', gridTemplateColumns: 'minmax(70px, max-content) minmax(0, 1fr)', columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalXS, margin: 0 },
  term: { color: tokens.colorNeutralForeground3 },
  value: { margin: 0, overflowWrap: 'anywhere' },
  list: { display: 'flex', flexDirection: 'column', gap: '2px', margin: 0, padding: 0, listStyle: 'none' },
  item: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, fontSize: tokens.fontSizeBase200, minWidth: 0 },
  yes: { color: tokens.colorStatusSuccessForeground1, display: 'inline-grid' },
  no: { color: tokens.colorNeutralForeground3, display: 'inline-grid' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS },
  status: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS },
  ok: { color: tokens.colorStatusSuccessForeground1 },
  warn: { color: tokens.colorStatusWarningForeground1 },
  bad: { color: tokens.colorStatusDangerForeground1 },
  muted: { color: tokens.colorNeutralForeground3 }
})

function Rows({ rows }: { rows: [string, string | undefined][] }): React.JSX.Element {
  const styles = useStyles()
  return (
    <dl className={styles.rows}>
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} style={{ display: 'contents' }}>
            <dt className={styles.term}>{label}</dt>
            <dd className={styles.value}>{value}</dd>
          </div>
        ))}
    </dl>
  )
}

/**
 * What the Inspector shows when nothing is selected: the document itself. The file (name, place, size, pages), its
 * properties, its protection and what the owner allows, its signatures, and the things you may want to do about them.
 */
export function DocumentInspector({ tabId, onClose }: { tabId: string; onClose: () => void }): React.JSX.Element | null {
  const styles = useStyles()
  const info = useWorkspace((s) => s.documents[tabId])
  const reports = useSignatures((s) => s.reports[tabId])
  const hasFields = useMarkup((s) => documentHasFields(s.docs[tabId]))
  if (!info) return null

  const folder = info.path ? info.path.slice(0, Math.max(info.path.lastIndexOf('\\'), info.path.lastIndexOf('/'))) : ''
  const signatures = reports && reports.length > 0 ? describeSignatures(reports) : undefined
  const restricted = isRestricted(info.security)

  return (
    <div className={styles.root} role="region" aria-label="Document details" data-inspector="document">
      <PanelHeader title="Document" onClose={onClose} />
      <FormSection title="File">
        <Rows
          rows={[
            ['Name', info.name],
            ['Folder', folder || 'Not saved yet'],
            ['Size', formatBytes(info.fileSize)],
            ['Pages', String(info.pageCount)],
            ['Page size', pageSizeLabel(info)],
            ['Form', hasFields ? 'Fillable form' : undefined]
          ]}
        />
      </FormSection>
      <FormSection title="Properties">
        <Rows
          rows={[
            ['Title', info.meta.Title],
            ['Author', info.meta.Author],
            ['Subject', info.meta.Subject],
            ['Keywords', info.meta.Keywords],
            ['Created', formatPdfDate(info.meta.CreationDate)],
            ['Modified', formatPdfDate(info.meta.ModDate)],
            ['Created with', info.meta.Creator],
            ['Producer', info.meta.Producer]
          ]}
        />
        {!info.meta.Title && !info.meta.Author && !info.meta.Subject && !info.meta.Creator && !info.meta.Producer && (
          <Text size={200} className={styles.muted}>
            This file carries no title or author.
          </Text>
        )}
      </FormSection>
      <FormSection title="Protection" description={info.security.encrypted ? (restricted ? 'Password protected. The owner limits what you can do:' : 'Password protected. You opened it as the owner, so nothing is limited.') : 'Not protected: anyone can open it and do anything.'}>
        {info.security.encrypted && (
          <ul className={styles.list}>
            {PERMISSION_CHOICES.map((choice) => {
              const allowed = !restricted || (info.security.permissions & choice.flag) !== 0
              return (
                <li key={choice.flag} className={styles.item}>
                  <span className={allowed ? styles.yes : styles.no}>{allowed ? <Checkmark16Regular /> : <Dismiss16Regular />}</span>
                  {choice.label}
                </li>
              )
            })}
          </ul>
        )}
        <div className={styles.actions}>
          <Button size="small" icon={<LockClosed16Filled />} onClick={() => runCommand('protect.password')}>
            {info.security.encrypted ? 'Change protection…' : 'Protect with password…'}
          </Button>
        </div>
      </FormSection>
      <FormSection title="Signatures">
        {signatures ? (
          <>
            <Text size={200} className={signatures.kind === 'ok' ? styles.ok : signatures.kind === 'bad' ? styles.bad : styles.warn}>
              {signatures.summary}
            </Text>
            <div className={styles.actions}>
              <Button size="small" onClick={() => showSignatureDetails(tabId)}>
                Details…
              </Button>
            </div>
          </>
        ) : (
          <>
            <Text size={200} className={styles.muted}>
              This document has no digital signatures.
            </Text>
            <div className={styles.actions}>
              <Button size="small" onClick={() => runCommand('sign.digital')}>
                Sign with a digital ID…
              </Button>
            </div>
          </>
        )}
      </FormSection>
      <FormSection title="Actions" last>
        <div className={styles.actions}>
          <Button size="small" onClick={() => showProperties(tabId)}>
            All properties…
          </Button>
          {info.path && (
            <Button size="small" onClick={() => void revealTabFile(tabId)}>
              Show in folder
            </Button>
          )}
          {info.path && (
            <Button size="small" onClick={() => void copyTabPath(tabId)}>
              Copy path
            </Button>
          )}
          <Button size="small" onClick={() => runCommand('save.reduced')}>
            Reduce file size…
          </Button>
        </div>
      </FormSection>
    </div>
  )
}

