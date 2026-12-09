import { Fragment, useEffect, useState } from 'react'
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Radio,
  RadioGroup,
  Spinner,
  Text,
  tokens
} from '@fluentui/react-components'
import type { CertificateChoice, CertificateInfo } from '@shared/ipc'
import {
  chooseIdentity,
  closeSignDialog,
  createIdentity,
  importAcrobatTrust,
  importTrustFiles,
  inspectIdentity,
  loadTrust,
  removeTrusted,
  setTrustOnline,
  showSignatureDetails,
  signTab,
  startPickingArea,
  trustCertificates,
  useSignatures,
  useSignDialog,
  useTrust
} from '../store/signing'
import { closeCompareDialog, compareWith, markAdditions, useCompareDialog, type Change } from '../store/compare'
import { closePdfaDialog, convertTab, usePdfaDialog } from '../store/pdfa'
import { useWorkspace } from '../store/workspace'

const useStyles = makeStyles({
  content: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusMedium,
    border: `1px solid ${tokens.colorNeutralStroke2}`
  },
  row: { display: 'flex', gap: tokens.spacingHorizontalS, flexWrap: 'wrap', alignItems: 'center' },
  muted: { color: tokens.colorNeutralForeground3 },
  list: { display: 'flex', flexDirection: 'column', gap: '2px', maxHeight: '260px', overflowY: 'auto' },
  change: {
    display: 'grid',
    gridTemplateColumns: 'auto auto minmax(0, 1fr)',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `2px ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusSmall,
    cursor: 'pointer',
    textAlign: 'left',
    border: 'none',
    background: 'none',
    color: tokens.colorNeutralForeground1,
    ':hover': { backgroundColor: tokens.colorSubtleBackgroundHover }
  },
  snippet: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  // A fixed first column keeps every badge on one line and the messages in a straight column.
  issue: { display: 'grid', gridTemplateColumns: '9rem minmax(0, 1fr)', columnGap: tokens.spacingHorizontalS, alignItems: 'start', '& > :first-child': { justifySelf: 'start', whiteSpace: 'nowrap' } },
  detail: { display: 'grid', gridTemplateColumns: 'max-content 1fr', columnGap: tokens.spacingHorizontalL, rowGap: '2px', margin: 0 }
})

const when = (iso: string | null): string => (iso ? new Date(iso).toLocaleString() : '—')
const plural = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`

// --- Sign with a digital ID -------------------------------------------------

export function SignDialog(): React.JSX.Element {
  const styles = useStyles()
  const { open, tabId, area } = useSignDialog()
  const info = useWorkspace((s) => (tabId ? s.documents[tabId] : undefined))
  const [identity, setIdentity] = useState<CertificateChoice | null>(null)
  const [password, setPassword] = useState('')
  const [certificate, setCertificate] = useState<CertificateInfo | null>(null)
  const [visible, setVisible] = useState(false)
  const [reason, setReason] = useState('')
  const [location, setLocation] = useState('')
  const [contact, setContact] = useState('')
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [fresh, setFresh] = useState({ name: '', organization: '', email: '', years: '3', password: '', confirm: '' })

  // The dialog hides while the signature's place is picked on the page, so its form must outlive that;
  // it is cleared only once the dialog is closed for good.
  useEffect(() => {
    if (tabId === null) {
      setIdentity(null)
      setPassword('')
      setCertificate(null)
      setVisible(false)
      setReason('')
      setLocation('')
      setContact('')
      setCreating(false)
      setError(null)
      setDone(null)
      setFresh({ name: '', organization: '', email: '', years: '3', password: '', confirm: '' })
    }
  }, [tabId])
  useEffect(() => {
    if (area) setVisible(true)
  }, [area])

  const check = async (path: string, secret: string): Promise<boolean> => {
    const result = await inspectIdentity(path, secret)
    if ('error' in result) {
      setCertificate(null)
      setError(result.error)
      return false
    }
    setError(null)
    setCertificate(result)
    return true
  }

  const choose = async (): Promise<void> => {
    const chosen = await chooseIdentity()
    if (chosen) {
      setIdentity(chosen)
      setCertificate(null)
      setError(null)
    }
  }

  const make = async (): Promise<void> => {
    setError(null)
    if (fresh.password !== fresh.confirm) return setError('The passwords don’t match. Re-enter them and try again.')
    setBusy(true)
    const result = await createIdentity({
      name: fresh.name,
      organization: fresh.organization,
      email: fresh.email,
      years: Number(fresh.years) || 3,
      password: fresh.password
    })
    setBusy(false)
    if (result && 'error' in result) return setError(result.error)
    if (result) {
      setIdentity(result)
      setPassword(fresh.password)
      setCreating(false)
      await check(result.path, fresh.password)
    }
  }

  const sign = async (): Promise<void> => {
    if (!tabId || !identity) return
    setError(null)
    setBusy(true)
    const result = await signTab(tabId, { certPath: identity.path, password, reason, location, contact, area: visible ? area : null })
    setBusy(false)
    if (result && 'error' in result) setError(result.error)
    else if (result) setDone(result.saved)
  }

  const needArea = visible && !area
  const ready = !!identity && password.length > 0 && !needArea

  return (
    <Dialog open={open && !!info} onOpenChange={(_event, data) => !data.open && closeSignDialog()} modalType="modal">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{creating ? 'Create a digital ID' : 'Sign with a digital ID'}</DialogTitle>
          <DialogContent className={styles.content}>
            {error && (
              <MessageBar intent="error">
                <MessageBarBody>{error}</MessageBarBody>
              </MessageBar>
            )}
            {done && (
              <MessageBar intent="success">
                <MessageBarBody>Signed copy saved to {done} and opened in a new tab. Don’t save changes to that copy in Folio, because saving rewrites the file and removes the signature.</MessageBarBody>
              </MessageBar>
            )}
            {creating ? (
              <div className={styles.section}>
                <Text className={styles.muted} size={200}>
                  A self-signed ID shows the document hasn’t changed since you signed it. Other people will see that no one has verified your identity.
                </Text>
                <Field label="Your name" required>
                  <Input value={fresh.name} onChange={(_event, data) => setFresh({ ...fresh, name: data.value })} />
                </Field>
                <Field label="Organization (optional)">
                  <Input value={fresh.organization} onChange={(_event, data) => setFresh({ ...fresh, organization: data.value })} />
                </Field>
                <Field label="Email (optional)">
                  <Input value={fresh.email} onChange={(_event, data) => setFresh({ ...fresh, email: data.value })} />
                </Field>
                <Field label="Valid for (years)">
                  <Input type="number" value={fresh.years} onChange={(_event, data) => setFresh({ ...fresh, years: data.value })} />
                </Field>
                <Field label="Password to protect the ID" required>
                  <Input type="password" value={fresh.password} onChange={(_event, data) => setFresh({ ...fresh, password: data.value })} />
                </Field>
                <Field label="Confirm password">
                  <Input type="password" value={fresh.confirm} onChange={(_event, data) => setFresh({ ...fresh, confirm: data.value })} />
                </Field>
              </div>
            ) : (
              <>
                <div className={styles.section}>
                  <Text weight="semibold">Digital ID</Text>
                  <div className={styles.row}>
                    <Button onClick={() => void choose()}>Choose a digital ID file (.pfx or .p12)…</Button>
                    <Button appearance="subtle" onClick={() => setCreating(true)}>
                      Create a digital ID…
                    </Button>
                  </div>
                  {identity && (
                    <>
                      <Text className={styles.muted}>{identity.name}</Text>
                      <Field label="Password">
                        <Input
                          type="password"
                          value={password}
                          onChange={(_event, data) => {
                            setPassword(data.value)
                            setCertificate(null)
                          }}
                          onBlur={() => password && !certificate && void check(identity.path, password)}
                        />
                      </Field>
                      {certificate && (
                        <dl className={styles.detail}>
                          <Text className={styles.muted}>Signer</Text>
                          <Text>{certificate.subject}{certificate.organization ? `, ${certificate.organization}` : ''}</Text>
                          <Text className={styles.muted}>Issued by</Text>
                          <Text>{certificate.selfSigned ? 'The signer (self-signed)' : certificate.issuer}</Text>
                          <Text className={styles.muted}>Valid</Text>
                          <Text>{when(certificate.notBefore)} to {when(certificate.notAfter)}</Text>
                        </dl>
                      )}
                    </>
                  )}
                </div>
                <div className={styles.section}>
                  <Text weight="semibold">Appearance</Text>
                  <RadioGroup value={visible ? 'visible' : 'invisible'} onChange={(_event, data) => setVisible(data.value === 'visible')}>
                    <Radio value="invisible" label="Invisible: stored in the file, nothing shown on the page" />
                    <Radio value="visible" label="Visible: a box on the page with the signer’s name and date" />
                  </RadioGroup>
                  {visible && (
                    <div className={styles.row}>
                      <Button onClick={startPickingArea}>{area ? 'Choose a different spot on the page…' : 'Choose where on the page…'}</Button>
                      <Text className={styles.muted}>{area ? `Page ${area.page + 1}` : 'No spot chosen yet'}</Text>
                    </div>
                  )}
                </div>
                <div className={styles.section}>
                  <Field label="Reason (optional)">
                    <Input value={reason} onChange={(_event, data) => setReason(data.value)} />
                  </Field>
                  <Field label="Location (optional)">
                    <Input value={location} onChange={(_event, data) => setLocation(data.value)} />
                  </Field>
                  <Field label="Contact (optional)">
                    <Input value={contact} onChange={(_event, data) => setContact(data.value)} />
                  </Field>
                </div>
                <Text className={styles.muted} size={200}>
                  The signed copy is saved as a new file. Timestamps from a timestamp authority aren’t added.
                </Text>
              </>
            )}
          </DialogContent>
          <DialogActions>
            {creating ? (
              <>
                <Button appearance="secondary" onClick={() => setCreating(false)}>
                  Back
                </Button>
                <Button
                  appearance="primary"
                  disabled={busy || !fresh.name.trim() || fresh.password.length < 4}
                  icon={busy ? <Spinner size="tiny" /> : undefined}
                  onClick={() => void make()}
                >
                  Create and save…
                </Button>
              </>
            ) : (
              <>
                <Button appearance="secondary" onClick={closeSignDialog}>
                  {done ? 'Close' : 'Cancel'}
                </Button>
                <Button
                  appearance="primary"
                  disabled={busy || !ready}
                  icon={busy ? <Spinner size="tiny" /> : undefined}
                  onClick={() => void sign()}
                >
                  Sign and save a copy…
                </Button>
              </>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}

// --- Signature details ------------------------------------------------------

const STATUS: Record<string, { label: string; color: 'success' | 'danger' | 'warning' | 'informative' }> = {
  valid: { label: 'Valid', color: 'success' },
  modified: { label: 'Changed since signing', color: 'danger' },
  invalid: { label: 'Invalid', color: 'danger' },
  unsupported: { label: 'Couldn’t be verified', color: 'warning' }
}

const TRUST: Record<string, { label: string; color: 'success' | 'danger' | 'warning' | 'informative' }> = {
  trusted: { label: 'Signer trusted', color: 'success' },
  untrusted: { label: 'Signer isn’t trusted yet', color: 'warning' },
  failed: { label: 'Certificate problem', color: 'danger' },
  unchecked: { label: 'Trust not checked', color: 'informative' }
}

const ROLE: Record<string, string> = { signer: 'Signer', intermediate: 'Issuing authority', anchor: 'Trusted certificate', top: 'Highest certificate found' }

const CERTIFICATION: Record<number, string> = {
  1: 'Certified: no changes are allowed.',
  2: 'Certified: form filling and signing are allowed.',
  3: 'Certified: form filling, signing and commenting are allowed.'
}

/** What is trusted for checking signatures, and the ways to add to it. */
export function TrustedCertificates(): React.JSX.Element {
  const styles = useStyles()
  const { listing, busy, message } = useTrust()
  useEffect(() => {
    void loadTrust()
  }, [])
  const own = listing?.certificates.filter((c) => c.kind !== 'acrobat') ?? []
  const fromAcrobat = (listing?.certificates.length ?? 0) - own.length
  return (
    <div className={styles.section}>
      <Text weight="semibold">Trusted certificates</Text>
      <Text className={styles.muted} size={200}>
        A signer is trusted when its certificate chain leads to one of these. {plural(listing?.certificates.length ?? 0, 'certificate')} trusted
        {fromAcrobat > 0 ? `, ${fromAcrobat} of them from Adobe Acrobat` : ''}.
      </Text>
      <div className={styles.row}>
        <Button size="small" disabled={busy} onClick={() => void importTrustFiles()}>
          Add certificate files…
        </Button>
        <Button size="small" disabled={busy} onClick={() => void importAcrobatTrust()}>
          Import from Adobe Acrobat
        </Button>
        {busy && <Spinner size="tiny" />}
      </div>
      <Checkbox
        checked={listing?.online ?? true}
        disabled={busy || !listing}
        onChange={(_event, data) => void setTrustOnline(data.checked === true)}
        label="Check revocation and download missing issuer certificates online"
      />
      {message && <Text size={200}>{message}</Text>}
      {own.length > 0 && (
        <div className={styles.list}>
          {own.map((certificate) => (
            <div key={certificate.sha256} className={styles.row}>
              <Text size={200} style={{ flex: 1, minWidth: 0 }} className={styles.snippet} title={certificate.subject}>
                {certificate.subject}
              </Text>
              <Button size="small" appearance="subtle" disabled={busy} aria-label={`Remove ${certificate.subject} from trusted certificates`} onClick={() => void removeTrusted(certificate.sha256)}>
                Remove
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function SignatureDetailsDialog(): React.JSX.Element | null {
  const styles = useStyles()
  const tabId = useSignatures((s) => s.details)
  const reports = useSignatures((s) => (s.details ? s.reports[s.details] : undefined))
  const busy = useTrust((s) => s.busy)
  if (!tabId || !reports) return null
  return (
    <Dialog open onOpenChange={(_event, data) => !data.open && showSignatureDetails(null)} modalType="modal">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Digital signatures</DialogTitle>
          <DialogContent className={styles.content}>
            {reports.map((report, index) => (
              <div key={index} className={styles.section}>
                <div className={styles.row}>
                  <Text weight="semibold">Signature {index + 1}</Text>
                  <Badge shape="rounded" appearance="tint" color={STATUS[report.status].color}>
                    {STATUS[report.status].label}
                  </Badge>
                  <Badge shape="rounded" appearance="tint" color={TRUST[report.trust.state].color}>
                    {TRUST[report.trust.state].label}
                  </Badge>
                </div>
                <Text>{report.message}</Text>
                {report.certification && <Text>{CERTIFICATION[report.certification]}</Text>}
                <dl className={styles.detail}>
                  <Text className={styles.muted}>Signer</Text>
                  <Text>{report.signer}</Text>
                  <Text className={styles.muted}>Issued by</Text>
                  <Text>{report.selfSigned ? 'The signer (self-signed)' : report.issuer}</Text>
                  <Text className={styles.muted}>Signed</Text>
                  <Text>{when(report.signedAt)}</Text>
                  {report.reason && (
                    <>
                      <Text className={styles.muted}>Reason</Text>
                      <Text>{report.reason}</Text>
                    </>
                  )}
                  {report.location && (
                    <>
                      <Text className={styles.muted}>Location</Text>
                      <Text>{report.location}</Text>
                    </>
                  )}
                  <Text className={styles.muted}>Certificate valid</Text>
                  <Text>{when(report.notBefore)} to {when(report.notAfter)}</Text>
                  <Text className={styles.muted}>Covers</Text>
                  <Text>{report.wholeFile ? 'The whole file' : 'Only part of the file (content was added after signing)'}</Text>
                </dl>
                {report.trust.path.length > 0 && (
                  <>
                    <Text weight="semibold" size={200}>
                      Certificate path
                    </Text>
                    <dl className={styles.detail}>
                      {[...report.trust.path].reverse().map((entry) => (
                        <Fragment key={entry.sha256}>
                          <Text className={styles.muted}>{ROLE[entry.role]}</Text>
                          <Text>{entry.subject}</Text>
                        </Fragment>
                      ))}
                    </dl>
                    {report.trust.notes.map((note) => (
                      <Text key={note} size={200} className={styles.muted}>
                        {note}
                      </Text>
                    ))}
                    {report.trust.problems.map((problem) => (
                      <Text key={problem} size={200} style={{ color: tokens.colorPaletteRedForeground1 }}>
                        {problem}
                      </Text>
                    ))}
                    {report.trust.state === 'untrusted' && (
                      <div className={styles.row}>
                        <Button
                          size="small"
                          disabled={busy}
                          onClick={() => {
                            const top = report.trust.path[report.trust.path.length - 1]
                            void trustCertificates([top.der], `Trusted from a signature by ${report.signer}`)
                          }}
                        >
                          Trust “{report.trust.path[report.trust.path.length - 1].subject}”
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
            <TrustedCertificates />
            <Text className={styles.muted} size={200}>
              Folio checks that the signed content is unchanged, that the signature matches the signer’s certificate, that the certificate chain leads to
              one you trust, and (if online checks are on) that none has been revoked. It doesn’t check timestamps or long-term validation data yet.
            </Text>
          </DialogContent>
          <DialogActions>
            <Button appearance="primary" onClick={() => showSignatureDetails(null)}>
              Close
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}

// --- Compare ----------------------------------------------------------------

export function CompareDialog(): React.JSX.Element | null {
  const styles = useStyles()
  const { tabId, running, comparison, error, needPassword } = useCompareDialog()
  const info = useWorkspace((s) => (tabId ? s.documents[tabId] : undefined))
  const scrollToPage = useWorkspace((s) => s.scrollToPage)
  const [password, setPassword] = useState('')
  const [marked, setMarked] = useState<number | null>(null)
  useEffect(() => {
    setMarked(null)
    setPassword('')
  }, [tabId, comparison])
  if (!tabId || !info) return null

  const pick = async (): Promise<void> => {
    const files = await window.api.openFileDialog()
    if (files.length === 0) return
    const data = files[0].data.slice().buffer
    await compareWith(files[0].name, data, '')
  }

  const added = comparison?.changes.filter((change) => change.kind === 'added') ?? []
  const removed = comparison?.changes.filter((change) => change.kind === 'removed') ?? []
  const words = (changes: Change[]): number => changes.reduce((sum, change) => sum + change.text.split(' ').length, 0)

  return (
    <Dialog open onOpenChange={(_event, data) => !data.open && closeCompareDialog()} modalType="modal">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Compare files</DialogTitle>
          <DialogContent className={styles.content}>
            <Text className={styles.muted}>
              The open document, {info.name}, is treated as the newer version. Choose the older file to see what changed in the text.
            </Text>
            {error && (
              <MessageBar intent="error">
                <MessageBarBody>{error}</MessageBarBody>
              </MessageBar>
            )}
            {needPassword && (
              <div className={styles.section}>
                <Field
                  label={`${needPassword.name} needs a password`}
                  validationState={needPassword.retry ? 'error' : 'none'}
                  validationMessage={needPassword.retry ? 'That password isn’t correct. Try again.' : undefined}
                >
                  <Input type="password" value={password} onChange={(_event, data) => setPassword(data.value)} />
                </Field>
                <div className={styles.row}>
                  <Button appearance="primary" disabled={!password} onClick={() => void compareWith(needPassword.name, needPassword.data, password)}>
                    Open and compare
                  </Button>
                </div>
              </div>
            )}
            {running && <Spinner label="Comparing…" />}
            {comparison && (
              <div className={styles.section}>
                {comparison.tooDifferent ? (
                  <Text>These files are too different to compare word by word. Check that you chose two versions of the same document.</Text>
                ) : comparison.changes.length === 0 ? (
                  <Text weight="semibold">No text differences found between {comparison.oldName} and {comparison.newName}.</Text>
                ) : (
                  <>
                    <Text weight="semibold">
                      {plural(words(added), 'word')} added, {plural(words(removed), 'word')} removed, across {plural(comparison.changes.length, 'change')}.
                    </Text>
                    <div className={styles.list}>
                      {comparison.changes.slice(0, 300).map((change, index) => (
                        <button
                          key={index}
                          type="button"
                          className={styles.change}
                          onClick={() => change.kind === 'added' && scrollToPage(tabId, change.page, change.rects[0]?.y)}
                          title={change.kind === 'added' ? 'Go to this change in the open document' : 'This text is only in the older file'}
                        >
                          <Badge shape="rounded" appearance="tint" color={change.kind === 'added' ? 'success' : 'danger'}>
                            {change.kind === 'added' ? 'Added' : 'Removed'}
                          </Badge>
                          <Text className={styles.muted}>p. {change.page + 1}</Text>
                          <span className={styles.snippet}>{change.text}</span>
                        </button>
                      ))}
                      {comparison.changes.length > 300 && <Text className={styles.muted}>{plural(comparison.changes.length - 300, 'more change')} not shown.</Text>}
                    </div>
                    <Text className={styles.muted} size={200}>
                      Page numbers for removed text refer to the older file. Only text is compared, not images or layout.
                    </Text>
                  </>
                )}
              </div>
            )}
            {marked !== null && (
              <MessageBar intent="success">
                <MessageBarBody>Highlighted {plural(marked, 'change')} in green. Undo (Ctrl+Z) removes them.</MessageBarBody>
              </MessageBar>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={closeCompareDialog}>
              Close
            </Button>
            {comparison && added.length > 0 && (
              <Button
                appearance="secondary"
                onClick={() => void markAdditions(tabId, comparison.changes).then(setMarked)}
              >
                Highlight added text
              </Button>
            )}
            <Button appearance="primary" disabled={running} onClick={() => void pick()}>
              {comparison ? 'Compare with another file…' : 'Choose the older file…'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}

// --- PDF/A ------------------------------------------------------------------

export function PdfaDialog(): React.JSX.Element | null {
  const styles = useStyles()
  const { tabId, report, checking, changes, error } = usePdfaDialog()
  const info = useWorkspace((s) => (tabId ? s.documents[tabId] : undefined))
  const busy = useWorkspace((s) => (tabId ? (s.views[tabId]?.busy ?? false) : false))
  const [message, setMessage] = useState<string | null>(null)
  useEffect(() => setMessage(null), [tabId])
  if (!tabId || !info) return null

  const convert = async (): Promise<void> => {
    setMessage(null)
    const result = await convertTab(tabId)
    if (!result.ok) setMessage(result.message)
  }
  const claimed = report?.claimed

  return (
    <Dialog open onOpenChange={(_event, data) => !data.open && closePdfaDialog()} modalType="modal">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>PDF/A archive format</DialogTitle>
          <DialogContent className={styles.content}>
            <Text className={styles.muted}>
              PDF/A is an archive format that keeps a file looking the same for decades. Folio checks {info.name} for common problems and can fix many of them.
            </Text>
            {(error || message) && (
              <MessageBar intent="error">
                <MessageBarBody>{error ?? message}</MessageBarBody>
              </MessageBar>
            )}
            {checking && <Spinner label="Checking the file…" />}
            {report && (
              <div className={styles.section}>
                <Text weight="semibold">
                  {claimed ? `This file claims to be ${claimed}.` : 'This file doesn’t claim to be PDF/A.'}
                </Text>
                {report.issues.length === 0 ? (
                  <Text>No problems found. Folio’s checks are limited, so validate with veraPDF if you need certainty.</Text>
                ) : (
                  report.issues.map((issue) => (
                    <div key={issue.id} className={styles.issue}>
                      <Badge shape="rounded" appearance="tint" color={issue.level === 'blocking' ? 'danger' : issue.level === 'fixed' ? 'informative' : 'warning'}>
                        {issue.level === 'blocking' ? 'Blocker' : issue.level === 'fixed' ? 'Auto-fixed' : 'Note'}
                      </Badge>
                      <Text>{issue.message}</Text>
                    </div>
                  ))
                )}
              </div>
            )}
            {changes && (
              <MessageBar intent="success">
                <MessageBarBody>
                  Converted to PDF/A-2b. {changes.join('; ')}.
                </MessageBarBody>
              </MessageBar>
            )}
            <Text className={styles.muted} size={200}>
              Conversion is best-effort, and Folio isn’t a validator. It doesn’t embed missing fonts or convert CMYK colors. Check the result with a validator such as veraPDF before you rely on it.
            </Text>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={closePdfaDialog}>
              Close
            </Button>
            <Button
              appearance="primary"
              disabled={checking || busy || !report || !report.convertible}
              icon={busy ? <Spinner size="tiny" /> : undefined}
              onClick={() => void convert()}
            >
              Convert to PDF/A-2b
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}

export function AdvancedDialogs(): React.JSX.Element {
  return (
    <>
      <SignDialog />
      <SignatureDetailsDialog />
      <CompareDialog />
      <PdfaDialog />
    </>
  )
}

