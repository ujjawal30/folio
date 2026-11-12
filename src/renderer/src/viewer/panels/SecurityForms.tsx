import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Button,
  Checkbox,
  Field,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  ProgressBar,
  Radio,
  RadioGroup,
  Spinner,
  Text,
  tokens
} from '@fluentui/react-components'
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

const useStyles = makeStyles({
  form: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM} ${tokens.spacingVerticalM} ${tokens.spacingHorizontalXXL}` },
  indented: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, paddingLeft: tokens.spacingHorizontalL },
  permissions: { display: 'flex', flexDirection: 'column' },
  muted: { color: tokens.colorNeutralForeground3 },
  list: { maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' },
  hit: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: tokens.spacingHorizontalS, padding: `2px ${tokens.spacingHorizontalXS}` },
  hitText: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  hiddenRow: { display: 'flex', flexDirection: 'column' }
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
    if (!needOpen && !restrict) return 'Choose a password to open the file, a restriction on what people can do, or both.'
    if (needOpen && userPassword.length === 0) return 'Enter the password to open the file.'
    if (needOpen && userPassword !== userConfirm) return 'The two open passwords are different.'
    if (restrict && ownerPassword.length === 0) return 'Enter an owner password, which is needed to change these restrictions later.'
    if (restrict && ownerPassword !== ownerConfirm) return 'The two owner passwords are different.'
    if (restrict && needOpen && ownerPassword === userPassword) return 'The owner password must be different from the open password.'
    return null
  }, [needOpen, restrict, userPassword, userConfirm, ownerPassword, ownerConfirm])

  const toggle = (flag: number, on: boolean): void => setAllowed((bits) => (on ? bits | flag : bits & ~flag))

  const report = (result: { ok: boolean; message?: string }): void => setError(result.ok ? null : (result.message ?? 'That did not work.'))

  const apply = async (): Promise<void> => {
    const owner = restrict ? ownerPassword : userPassword
    // Printing in high quality implies printing, and the file format requires it.
    let permissions = restrict ? allowed : ALL_ALLOWED
    if (permissions & PdfPermissionFlag.PrintHighQuality) permissions |= PdfPermissionFlag.Print
    report(await protectTab(tabId, { userPassword: needOpen ? userPassword : '', ownerPassword: owner, permissions }))
  }

  return (
    <div className={styles.form}>
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {restricted ? (
        <>
          <Text weight="semibold">This document is protected by its owner</Text>
          <Text size={200} className={styles.muted}>
            Some actions are not allowed. Enter the owner password to lift the restrictions, change the protection or remove it.
          </Text>
          <Field label="Owner password">
            <Input
              type="password"
              value={unlockPassword}
              onChange={(_event, data) => setUnlockPassword(data.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && unlockPassword) void unlockTab(tabId, unlockPassword).then(report)
              }}
            />
          </Field>
          <Text size={200} className={styles.muted}>
            Allowed now:{' '}
            {PERMISSION_CHOICES.filter((choice) => security.permissions & choice.flag)
              .map((choice) => choice.label.toLowerCase())
              .join(', ') || 'nothing beyond viewing'}
            .
          </Text>
          <Button appearance="primary" disabled={busy || unlockPassword.length === 0} onClick={() => void unlockTab(tabId, unlockPassword).then(report)}>
            Unlock
          </Button>
        </>
      ) : (
        <>
          {security.encrypted && (
            <MessageBar intent="info">
              <MessageBarBody>This document is protected. Choose new settings and enter the passwords again to change them, or remove the protection.</MessageBarBody>
            </MessageBar>
          )}
          <Checkbox checked={needOpen} label="Require a password to open the document" onChange={(_event, data) => setNeedOpen(data.checked === true)} />
          {needOpen && (
            <div className={styles.indented}>
              <Field label="Open password">
                <Input size="small" type="password" value={userPassword} onChange={(_event, data) => setUserPassword(data.value)} />
              </Field>
              <Field label="Confirm open password">
                <Input size="small" type="password" value={userConfirm} onChange={(_event, data) => setUserConfirm(data.value)} />
              </Field>
            </div>
          )}
          <Checkbox checked={restrict} label="Restrict what people can do" onChange={(_event, data) => setRestrict(data.checked === true)} />
          {restrict && (
            <div className={styles.indented}>
              <Field label="Owner password">
                <Input size="small" type="password" value={ownerPassword} onChange={(_event, data) => setOwnerPassword(data.value)} />
              </Field>
              <Field label="Confirm owner password">
                <Input size="small" type="password" value={ownerConfirm} onChange={(_event, data) => setOwnerConfirm(data.value)} />
              </Field>
              <Text weight="semibold">Allow</Text>
              <div className={styles.permissions}>
                {PERMISSION_CHOICES.map((choice) => (
                  <Checkbox key={choice.flag} checked={(allowed & choice.flag) !== 0} label={choice.label} onChange={(_event, data) => toggle(choice.flag, data.checked === true)} />
                ))}
              </div>
            </div>
          )}
          <Text size={200} className={styles.muted}>
            Uses 256-bit AES encryption. Passwords cannot be recovered, so keep them somewhere safe. The protection is written when you save.
          </Text>
          {problem && (needOpen || restrict) && (
            <Text size={200} className={styles.muted}>
              {problem}
            </Text>
          )}
          <Button appearance="primary" disabled={busy || problem !== null} icon={busy ? <Spinner size="tiny" /> : undefined} onClick={() => void apply()}>
            Apply protection
          </Button>
          {security.encrypted && (
            <Button appearance="subtle" disabled={busy} onClick={() => void removeProtectionTab(tabId).then(report)}>
              Remove protection
            </Button>
          )}
        </>
      )}
    </div>
  )
}

// --- Remove hidden information ------------------------------------------------

export function SanitizeForm({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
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
      (cause: unknown) => current && setError(cause instanceof Error ? cause.message : String(cause))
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
    <div className={styles.form}>
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {nothing && (
        <MessageBar intent="info">
          <MessageBarBody>Nothing of the chosen kinds was found.</MessageBarBody>
        </MessageBar>
      )}
      {!found && !error && <Spinner size="tiny" label="Looking through the file…" />}
      {found &&
        HIDDEN_ROWS.map((row) => {
          const count = row.count(found)
          return (
            <div key={row.key} className={styles.hiddenRow}>
              <Checkbox
                checked={options[row.key] && count > 0}
                disabled={count === 0}
                label={row.label}
                onChange={(_event, data) => setOptions((current) => ({ ...current, [row.key]: data.checked === true }))}
              />
              <Text size={200} className={styles.muted} style={{ paddingLeft: '28px' }}>
                {count === 0 ? 'None found' : row.detail(found)}
              </Text>
            </div>
          )
        })}
      <Text size={200} className={styles.muted}>
        Form fields and links stay. Unused objects left behind in the file are dropped as well. If the file is password protected, the protection is removed from the result.
      </Text>
      <Button appearance="primary" disabled={!anything || busy} icon={busy ? <Spinner size="tiny" /> : undefined} onClick={() => void remove()}>
        Remove selected
      </Button>
    </div>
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
      useWorkspace.getState().notify('error', `The search failed. ${String(error)}`)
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
      .notify(added > 0 ? 'info' : 'warning', added > 0 ? `Marked ${added} ${added === 1 ? 'place' : 'places'} for redaction. Review them, then apply.` : 'Nothing was marked.')
    setResult(null)
    // The marks are drawn in redact mode.
    if (added > 0) useWorkspace.getState().patchView(tabId, { mode: 'redact', tool: 'select' })
  }

  return (
    <div className={styles.form}>
      <RadioGroup value={kind} onChange={(_event, data) => setKind(data.value as 'text' | 'patterns')}>
        <Radio value="text" label="A word or phrase" />
        {kind === 'text' && (
          <div className={styles.indented}>
            <Input
              size="small"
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
            <Checkbox checked={matchCase} label="Match case" onChange={(_event, data) => setMatchCase(data.checked === true)} />
          </div>
        )}
        <Radio value="patterns" label="Kinds of personal information" />
        {kind === 'patterns' && (
          <div className={styles.indented}>
            {(Object.keys(PATTERNS) as PatternId[]).map((id) => (
              <Checkbox
                key={id}
                checked={chosen.includes(id)}
                label={`${PATTERNS[id].label} (${PATTERNS[id].example})`}
                onChange={(_event, data) => {
                  setResult(null)
                  setChosen((list) => (data.checked === true ? [...list, id] : list.filter((item) => item !== id)))
                }}
              />
            ))}
          </div>
        )}
      </RadioGroup>
      {running && <ProgressBar value={progress} />}
      {result && (
        <>
          <Text weight="semibold">
            {result.targets.length === 0 ? 'Nothing was found.' : `Found ${result.targets.length}${result.truncated ? ' or more' : ''} ${result.targets.length === 1 ? 'place' : 'places'}.`}
          </Text>
          <div className={styles.list}>
            {result.targets.slice(0, 200).map((target, index) => (
              <div key={index} className={styles.hit}>
                <span className={styles.hitText}>{target.text}</span>
                <span className={styles.muted}>Page {target.page + 1}</span>
              </div>
            ))}
            {result.targets.length > 200 && <Text className={styles.muted}>and {result.targets.length - 200} more.</Text>}
          </div>
          {result.unlocated > 0 && (
            <Text size={200} className={styles.muted}>
              {result.unlocated} {result.unlocated === 1 ? 'item was' : 'items were'} seen in the text but could not be located on the page, so {result.unlocated === 1 ? 'it was' : 'they were'} not marked. Mark {result.unlocated === 1 ? 'it' : 'them'} by hand.
            </Text>
          )}
        </>
      )}
      {result && result.targets.length > 0 ? (
        <Button appearance="primary" disabled={marking} icon={marking ? <Spinner size="tiny" /> : undefined} onClick={() => void mark()}>
          Mark all {result.targets.length}
        </Button>
      ) : (
        <Button appearance="primary" disabled={!ready || running} icon={running ? <Spinner size="tiny" /> : undefined} onClick={() => void find()}>
          Find
        </Button>
      )}
    </div>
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
    <div className={styles.form}>
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      <Text>
        {marks.length === 0
          ? 'No marks yet. Mark text or areas with the redact tools, or find text to mark.'
          : `${marks.length} ${marks.length === 1 ? 'mark' : 'marks'} on ${pages} ${pages === 1 ? 'page' : 'pages'} will be applied. The text, image pixels and shapes under them are permanently removed, and so are any comments, links and form fields they cover.`}
      </Text>
      <Text size={200} className={styles.muted}>
        You can undo this until you close the document. Once the file is saved and closed, the content cannot be recovered.
      </Text>
      <Checkbox checked={hidden} label="Also remove hidden information: document information, metadata, attachments, comments and scripts" onChange={(_event, data) => setHidden(data.checked === true)} />
      <Button appearance="primary" disabled={busy || marks.length === 0} icon={busy ? <Spinner size="tiny" /> : undefined} onClick={() => void apply()}>
        Apply redactions
      </Button>
    </div>
  )
}
