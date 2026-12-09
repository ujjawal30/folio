import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Input, makeStyles, Spinner, Text, tokens } from '@fluentui/react-components'
import { PdfPermissionFlag } from '@embedpdf/models'
import type { HiddenInspection, HiddenOptions } from '../../engine/types'
import { useMarkup } from '../../store/markup'
import { isRestricted, PERMISSION_CHOICES, permissionSet } from '../../store/permissions'
import { findTargets, markTargets, PATTERNS, type FindResult, type PatternId } from '../../store/redaction'
import {
  applyRedactionsTab,
  inspectHiddenTab,
  protectTab,
  redactionMarks,
  removeHiddenTab,
  removeProtectionTab,
  unlockTab
} from '../../store/security'
import { useWorkspace } from '../../store/workspace'
import { ALL_ALLOWED, DEFAULT_HIDDEN, HIDDEN_ROWS } from './securityRows'
import { CheckOption, ChoiceList, FormSection, PropertyGrid, PropertyRow } from '../../ui/index'
import { AppliesTo, plural as pluralOf, TaskForm } from './TaskForm'

const useStyles = makeStyles({
  // Inputs have a width of their own; in a narrow panel they give way to the column.
  fill: { '& .fui-Input': { width: '100%', minWidth: 0 } },
  permissions: { display: 'flex', flexDirection: 'column' },
  subheading: { color: tokens.colorNeutralForeground2 },
  muted: { color: tokens.colorNeutralForeground3 },
  list: { maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' },
  hit: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: tokens.spacingHorizontalS, padding: `2px ${tokens.spacingHorizontalXS}` },
  hitText: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
})

const useBusy = (tabId: string): boolean => useWorkspace((s) => s.views[tabId]?.busy ?? false)

// --- Protect with password ----------------------------------------------------

export function ProtectForm({ tabId }: { tabId: string }): React.JSX.Element | null {
  const info = useWorkspace((s) => s.documents[tabId])
  if (!info) return null
  // Keyed by the document so a reload (after protecting) starts the form afresh.
  return <ProtectBody key={`${tabId}:${info.engineId}`} tabId={tabId} />
}

function ProtectBody({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const info = useWorkspace((s) => s.documents[tabId])!
  const busy = useBusy(tabId)
  const security = info.security
  const restricted = isRestricted(security)
  const [needOpen, setNeedOpen] = useState(false)
  const [userPassword, setUserPassword] = useState('')
  const [userConfirm, setUserConfirm] = useState('')
  const [restrict, setRestrict] = useState(security.encrypted && permissionSet(security.permissions) !== permissionSet(ALL_ALLOWED))
  const [ownerPassword, setOwnerPassword] = useState('')
  const [ownerConfirm, setOwnerConfirm] = useState('')
  const [allowed, setAllowed] = useState<number>(security.encrypted ? permissionSet(security.permissions) : ALL_ALLOWED)
  const [unlockPassword, setUnlockPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  const problem = useMemo(() => {
    if (!needOpen && !restrict) return 'Set a password to open the file, restrict what people can do, or both.'
    if (needOpen && userPassword.length === 0) return 'Enter the password to open the file.'
    if (needOpen && userPassword !== userConfirm) return 'The open passwords don’t match.'
    if (restrict && ownerPassword.length === 0) return 'Enter an owner password. You’ll need it to change these restrictions later.'
    if (restrict && ownerPassword !== ownerConfirm) return 'The owner passwords don’t match.'
    if (restrict && needOpen && ownerPassword === userPassword) return 'The owner password must be different from the open password.'
    return null
  }, [needOpen, restrict, userPassword, userConfirm, ownerPassword, ownerConfirm])

  const toggle = (flag: number, on: boolean): void => setAllowed((bits) => (on ? bits | flag : bits & ~flag))

  const report = (result: { ok: boolean; message?: string }): void => setError(result.ok ? null : (result.message ?? 'Something went wrong and the change wasn’t made. Try again.'))

  const apply = async (): Promise<void> => {
    const owner = restrict ? ownerPassword : userPassword
    // Printing in high quality implies printing, and the file format requires it.
    let permissions = restrict ? allowed : ALL_ALLOWED
    if (permissions & PdfPermissionFlag.PrintHighQuality) permissions |= PdfPermissionFlag.Print
    report(await protectTab(tabId, { userPassword: needOpen ? userPassword : '', ownerPassword: owner, permissions }))
  }

  if (restricted) {
    return (
      <TaskForm applyLabel="Unlock" onApply={() => void unlockTab(tabId, unlockPassword).then(report)} disabled={unlockPassword.length === 0} disabledReason="Enter the owner password." busy={busy} notices={[error ? { intent: 'danger', text: error } : null]}>
        <AppliesTo tabId={tabId} />
        <FormSection title="This document is protected by its owner" description="Some actions aren’t allowed. Enter the owner password to lift the restrictions, change the protection or remove it.">
          <PropertyGrid>
            <PropertyRow label="Owner password">
              <Input
                size="small"
                className={styles.fill}
                aria-label="Owner password"
                type="password"
                value={unlockPassword}
                onChange={(_event, data) => setUnlockPassword(data.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && unlockPassword) void unlockTab(tabId, unlockPassword).then(report)
                }}
              />
            </PropertyRow>
          </PropertyGrid>
        </FormSection>
        <FormSection last>
          <Text size={200} className={styles.muted}>
            Allowed now:{' '}
            {PERMISSION_CHOICES.filter((choice) => security.permissions & choice.flag)
              .map((choice) => choice.label.toLowerCase())
              .join(', ') || 'nothing beyond viewing'}
            .
          </Text>
        </FormSection>
      </TaskForm>
    )
  }

  return (
    <TaskForm
      applyLabel="Apply protection"
      onApply={() => void apply()}
      disabled={problem !== null}
      disabledReason={problem ?? undefined}
      summary="Protection takes effect when you save the file."
      busy={busy}
      extra={
        security.encrypted && (
          <Button appearance="subtle" disabled={busy} onClick={() => void removeProtectionTab(tabId).then(report)}>
            Remove protection
          </Button>
        )
      }
      notices={[error ? { intent: 'danger', text: error } : null, security.encrypted ? { intent: 'info', text: 'This document is protected. Choose new settings and enter the passwords again to change them, or remove the protection.' } : null]}
    >
      <AppliesTo tabId={tabId} />
      <FormSection title="Open password">
        <CheckOption label="Require a password to open" description="People need the password to open this file." checked={needOpen} onChange={setNeedOpen} />
        {needOpen && (
          <PropertyGrid>
            <PropertyRow label="Password">
              <Input size="small" className={styles.fill} aria-label="Open password" type="password" value={userPassword} onChange={(_event, data) => setUserPassword(data.value)} />
            </PropertyRow>
            <PropertyRow label="Confirm password">
              <Input size="small" className={styles.fill} aria-label="Confirm open password" type="password" value={userConfirm} onChange={(_event, data) => setUserConfirm(data.value)} />
            </PropertyRow>
          </PropertyGrid>
        )}
      </FormSection>
      <FormSection title="Permissions">
        <CheckOption label="Restrict what people can do" description="An owner password is needed to change this later." checked={restrict} onChange={setRestrict} />
        {restrict && (
          <>
            <PropertyGrid>
              <PropertyRow label="Owner password">
                <Input size="small" className={styles.fill} aria-label="Owner password" type="password" value={ownerPassword} onChange={(_event, data) => setOwnerPassword(data.value)} />
              </PropertyRow>
              <PropertyRow label="Confirm password">
                <Input size="small" className={styles.fill} aria-label="Confirm owner password" type="password" value={ownerConfirm} onChange={(_event, data) => setOwnerConfirm(data.value)} />
              </PropertyRow>
            </PropertyGrid>
            <Text size={200} weight="semibold" className={styles.subheading}>
              Allow people to
            </Text>
            <div className={styles.permissions}>
              {PERMISSION_CHOICES.map((choice) => (
                <CheckOption key={choice.flag} label={choice.label} checked={(allowed & choice.flag) !== 0} onChange={(on) => toggle(choice.flag, on)} />
              ))}
            </div>
          </>
        )}
      </FormSection>
      <FormSection last>
        <Text size={200} className={styles.muted}>
          Uses 256-bit AES encryption. Passwords cannot be recovered, so keep them somewhere safe.
        </Text>
      </FormSection>
    </TaskForm>
  )
}

// --- Remove hidden information ------------------------------------------------

export function SanitizeForm({ tabId }: { tabId: string }): React.JSX.Element {
  const busy = useBusy(tabId)
  const engineId = useWorkspace((s) => s.documents[tabId]?.engineId)
  const [found, setFound] = useState<HiddenInspection | null>(null)
  const [options, setOptions] = useState<HiddenOptions>(DEFAULT_HIDDEN)
  const [error, setError] = useState<string | null>(null)
  const [nothing, setNothing] = useState(false)

  // Looked at again whenever the document is reloaded (after a removal, for example).
  useEffect(() => {
    let current = true
    setFound(null)
    inspectHiddenTab(tabId).then(
      (result) => current && setFound(result),
      () => current && setError('Folio couldn’t check this file for hidden information. Try again.')
    )
    return () => {
      current = false
    }
  }, [tabId, engineId])

  const anything = found !== null && HIDDEN_ROWS.some((row) => options[row.key] && row.count(found) > 0)

  const remove = async (): Promise<void> => {
    setError(null)
    setNothing(false)
    const result = await removeHiddenTab(tabId, options)
    if (!result.ok) setError(result.message)
    else if (result.report.removed.length === 0) setNothing(true)
  }

  return (
    <TaskForm
      applyLabel="Remove selected"
      onApply={() => void remove()}
      disabled={!anything}
      busy={busy}
      summary="Removes the selected items from this file."
      disabledReason={found === null ? undefined : !HIDDEN_ROWS.some((row) => row.count(found) > 0) ? 'No hidden information found in this file.' : 'Select what to remove.'}
      notices={[error ? { intent: 'danger', text: error } : null, nothing ? { intent: 'info', text: 'None of the selected items were found in this file.' } : null]}
    >
      <AppliesTo tabId={tabId} />
      <FormSection title="Hidden information" description="Form fields and links stay. Unused data left behind in the file is dropped as well. If the file is password protected, the protection is removed from the result." last>
        {!found && !error && <Spinner size="tiny" label="Looking through the file…" />}
        {found &&
          HIDDEN_ROWS.map((row) => {
            const count = row.count(found)
            return (
              <CheckOption
                key={row.key}
                label={row.label}
                description={count === 0 ? 'None found' : row.detail(found)}
                checked={options[row.key] && count > 0}
                disabled={count === 0}
                onChange={(on) => setOptions((current) => ({ ...current, [row.key]: on }))}
              />
            )
          })}
      </FormSection>
    </TaskForm>
  )
}

// --- Find text to redact ------------------------------------------------------

export function RedactFindForm({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const [kind, setKind] = useState<'text' | 'patterns'>('text')
  const [text, setText] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [chosen, setChosen] = useState<PatternId[]>(['ssn', 'email'])
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<FindResult | null>(null)
  const [marking, setMarking] = useState(false)
  const cancelled = useRef(false)
  useEffect(
    () => () => {
      cancelled.current = true
    },
    []
  )

  const ready = kind === 'text' ? text.length > 0 : chosen.length > 0

  const find = async (): Promise<void> => {
    setRunning(true)
    setResult(null)
    setProgress(0)
    try {
      const found = await findTargets(
        tabId,
        kind === 'text' ? { kind, text, matchCase } : { kind, patterns: chosen },
        (done, total) => setProgress(done / Math.max(1, total)),
        () => cancelled.current
      )
      if (!cancelled.current) setResult(found)
    } catch (error) {
      const detail = (error instanceof Error ? error.message : String(error)).replace(/^Error:\s*/, '')
      useWorkspace.getState().notify('error', `The search didn’t finish. Try again. (${detail})`)
    } finally {
      if (!cancelled.current) setRunning(false)
    }
  }

  const mark = async (): Promise<void> => {
    if (!result) return
    setMarking(true)
    const added = await markTargets(tabId, result.targets)
    setMarking(false)
    useWorkspace
      .getState()
      .notify(added > 0 ? 'info' : 'warning', added > 0 ? `Added ${added} redaction ${added === 1 ? 'mark' : 'marks'}. Review them, then apply the redactions.` : 'No marks were added. Try different text, or draw an area to mark by hand.')
    setResult(null)
    // The marks are drawn in redact mode.
    if (added > 0) useWorkspace.getState().patchView(tabId, { mode: 'redact', tool: 'select' })
  }

  const hasHits = !!result && result.targets.length > 0
  return (
    <TaskForm
      applyLabel={hasHits ? `Mark all ${result.targets.length}` : 'Find'}
      onApply={() => void (hasHits ? mark() : find())}
      summary={hasHits ? 'Marking doesn’t remove anything yet. Apply the redactions to remove the marked content.' : 'Looks through every page.'}
      disabledReason={kind === 'text' ? 'Type the word or phrase to find.' : 'Choose at least one kind of information.'}
      disabled={hasHits ? false : !ready}
      busy={hasHits ? marking : running}
      progress={running ? progress : null}
    >
      <FormSection title="Find" last={!result}>
        <ChoiceList
          label="What to find"
          value={kind}
          onChange={(id) => setKind(id as 'text' | 'patterns')}
          choices={[
            {
              id: 'text',
              title: 'A word or phrase',
              children: (
                <>
                  <Input
                    size="small"
                    className={styles.fill}
                    aria-label="Text to find"
                    value={text}
                    onChange={(_event, data) => {
                      setText(data.value)
                      setResult(null)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && ready && !running) void find()
                    }}
                  />
                  <CheckOption label="Match case" checked={matchCase} onChange={setMatchCase} />
                </>
              )
            },
            {
              id: 'patterns',
              title: 'Kinds of personal information',
              children: (Object.keys(PATTERNS) as PatternId[]).map((id) => (
                <CheckOption
                  key={id}
                  label={`${PATTERNS[id].label} (${PATTERNS[id].example})`}
                  checked={chosen.includes(id)}
                  onChange={(on) => {
                    setResult(null)
                    setChosen((list) => (on ? [...list, id] : list.filter((item) => item !== id)))
                  }}
                />
              ))
            }
          ]}
        />
      </FormSection>
      {result && (
        <FormSection title={result.targets.length === 0 ? 'No matches found' : `Found ${result.targets.length}${result.truncated ? ' or more' : ''} ${result.targets.length === 1 ? 'match' : 'matches'}`} last>
          <div className={styles.list}>
            {result.targets.slice(0, 200).map((target, index) => (
              <div key={index} className={styles.hit}>
                <span className={styles.hitText}>{target.text}</span>
                <span className={styles.muted}>Page {target.page + 1}</span>
              </div>
            ))}
            {result.targets.length > 200 && <Text className={styles.muted}>{result.targets.length - 200} more not shown.</Text>}
          </div>
          {result.unlocated > 0 && (
            <Text size={200} className={styles.muted}>
              {result.unlocated} {result.unlocated === 1 ? 'match was' : 'matches were'} found in the text but not on the page, so {result.unlocated === 1 ? 'it wasn’t' : 'they weren’t'} marked. Mark {result.unlocated === 1 ? 'it' : 'them'} by hand.
            </Text>
          )}
        </FormSection>
      )}
    </TaskForm>
  )
}

// --- Apply redactions ---------------------------------------------------------

export function RedactApplyForm({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const busy = useBusy(tabId)
  useMarkup((s) => s.docs[tabId]) // re-read the marks when they change
  const [hidden, setHidden] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const marks = redactionMarks(tabId)
  const pages = new Set(marks.map((mark) => mark.pageIndex)).size

  const apply = async (): Promise<void> => {
    setError(null)
    const result = await applyRedactionsTab(tabId, hidden ? DEFAULT_HIDDEN : undefined)
    if (result.ok) useWorkspace.getState().patchView(tabId, { mode: 'view', tool: 'select' })
    else setError(result.message)
  }

  return (
    <TaskForm
      applyLabel="Apply redactions"
      onApply={() => void apply()}
      disabled={marks.length === 0}
      disabledReason="No marks yet. Mark text or an area first."
      summary={`Permanently removes what is under ${pluralOf(marks.length, 'mark')} on ${pluralOf(pages, 'page')}.`}
      busy={busy}
      notices={[error ? { intent: 'danger', text: error } : null]}
    >
      <FormSection
        title="Marks to apply"
        description={
          marks.length === 0
            ? 'No marks yet. Mark text or areas with the redaction tools, or find text to mark.'
            : `${marks.length} ${marks.length === 1 ? 'mark' : 'marks'} on ${pages} ${pages === 1 ? 'page' : 'pages'} will be applied. The text, parts of images and shapes under them are permanently removed, along with any comments, links and form fields they cover.`
        }
      >
        <Text size={200} className={styles.muted}>
          You can undo this until you save and close the file. After that, the removed content cannot be recovered.
        </Text>
      </FormSection>
      <FormSection last>
        <CheckOption label="Also remove hidden information" description="Document information, metadata, attachments, comments and scripts." checked={hidden} onChange={setHidden} />
      </FormSection>
    </TaskForm>
  )
}
