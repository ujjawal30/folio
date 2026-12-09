import { makeStyles, Text, tokens } from '@fluentui/react-components'
import { ArrowDownload20Regular, Checkmark16Regular, Copy20Regular, Dismiss16Regular, DocumentBulletList20Regular, FolderOpen20Regular, Info20Regular, LockClosed20Regular, Signature20Regular } from '@fluentui/react-icons'
import { runCommand } from '../commands/registry'
import { formatBytes, formatPdfDate, pageSizeLabel } from '../shell/DocumentProperties'
import { showProperties } from '../store/actions'
import { documentHasFields, useMarkup } from '../store/markup'
import { isRestricted, PERMISSION_CHOICES } from '../store/permissions'
import { copyTabPath, revealTabFile } from '../store/tabs'
import { showSignatureDetails, useSignatures } from '../store/signing'
import { useWorkspace } from '../store/workspace'
import { ActionButton, ActionGrid, FormSection, PanelHeader } from '../ui/index'
import { describeSignatures } from './signatureSummary'
import { Document20Regular } from '@fluentui/react-icons'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' },
  rows: { display: 'grid', gridTemplateColumns: 'minmax(70px, max-content) minmax(0, 1fr)', columnGap: tokens.spacingHorizontalM, rowGap: tokens.spacingVerticalXS, margin: 0 },
  term: { color: tokens.colorNeutralForeground3 },
  // A long value (a folder path, a producer string) shows two lines and the rest on hover, so one row cannot push the panel down.
  value: { margin: 0, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' },
  list: { display: 'flex', flexDirection: 'column', gap: '2px', margin: 0, padding: 0, listStyle: 'none' },
  item: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, fontSize: tokens.fontSizeBase200, minWidth: 0 },
  yes: { color: tokens.colorStatusSuccessForeground1, display: 'inline-grid' },
  no: { color: tokens.colorNeutralForeground3, display: 'inline-grid' },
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
            <dd className={styles.value} title={value}>
              {value}
            </dd>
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
      <PanelHeader title="Document" icon={<Document20Regular />} onClose={onClose} />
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
            No title or author is set.
          </Text>
        )}
      </FormSection>
      <FormSection title="Protection" description={info.security.encrypted ? (restricted ? 'Password protected. The owner has limited what you can do:' : 'Password protected. You opened it as the owner, so there are no restrictions.') : 'Not protected. Anyone can open and edit this document.'}>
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
        <ActionGrid label="Protection" columns={1}>
          <ActionButton label={info.security.encrypted ? 'Change protection' : 'Protect with password'} icon={<LockClosed20Regular />} onClick={() => runCommand('protect.password')} />
        </ActionGrid>
      </FormSection>
      <FormSection title="Signatures">
        {signatures ? (
          <>
            <Text size={200} className={signatures.kind === 'ok' ? styles.ok : signatures.kind === 'bad' ? styles.bad : styles.warn}>
              {signatures.summary}
            </Text>
            <ActionGrid label="Signatures" columns={1}>
              <ActionButton label="Signature details" icon={<Info20Regular />} onClick={() => showSignatureDetails(tabId)} />
            </ActionGrid>
          </>
        ) : (
          <>
            <Text size={200} className={styles.muted}>
              This document has no digital signatures.
            </Text>
            <ActionGrid label="Signatures" columns={1}>
              <ActionButton label="Sign with a digital ID" icon={<Signature20Regular />} onClick={() => runCommand('sign.digital')} />
            </ActionGrid>
          </>
        )}
      </FormSection>
      <FormSection title="Actions" last>
        <ActionGrid label="Actions">
          <ActionButton label="All properties" icon={<DocumentBulletList20Regular />} onClick={() => showProperties(tabId)} />
          <ActionButton label="Reduce file size" icon={<ArrowDownload20Regular />} onClick={() => runCommand('save.reduced')} />
          {info.path && <ActionButton label="Show in folder" icon={<FolderOpen20Regular />} onClick={() => void revealTabFile(tabId)} />}
          {info.path && <ActionButton label="Copy path" icon={<Copy20Regular />} onClick={() => void copyTabPath(tabId)} />}
        </ActionGrid>
      </FormSection>
    </div>
  )
}

