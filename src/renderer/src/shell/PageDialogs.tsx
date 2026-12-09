import { useEffect, useMemo, useState } from 'react'
import { Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Input, makeStyles, Radio, RadioGroup, Select, Spinner, Text, tokens } from '@fluentui/react-components'
import { PdfError } from '../engine/types'
import { closePageDialogs, countPages, extractToNewTab, formatPageRanges, insertPagesFromFile, parsePageRanges, replacePagesFromFile, splitToFolder, usePageDialogs } from '../store/pages'
import { useWorkspace } from '../store/workspace'

const useStyles = makeStyles({
  content: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  muted: { color: tokens.colorNeutralForeground3 }
})

const baseName = (name: string): string => name.replace(/\.pdf$/i, '')

/** The tab a page dialog works on, with its current selection. */
function useTarget(tabId: string | null): { pageCount: number; name: string; selection: number[] } | null {
  const info = useWorkspace((s) => (tabId ? s.documents[tabId] : undefined))
  const selection = useWorkspace((s) => (tabId ? s.views[tabId]?.pageSelection : undefined))
  return info && tabId ? { pageCount: info.pageCount, name: info.name, selection: selection ?? [] } : null
}

// --- Extract ----------------------------------------------------------------

function ExtractDialog(): React.JSX.Element | null {
  const styles = useStyles()
  const tabId = usePageDialogs((s) => s.extractTab)
  const target = useTarget(tabId)
  const [text, setText] = useState('')
  const [remove, setRemove] = useState(false)

  useEffect(() => {
    if (!target) return
    setText(target.selection.length > 0 ? formatPageRanges(target.selection) : `1-${target.pageCount}`)
    setRemove(false)
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId])

  if (!tabId || !target) return null
  const parsed = parsePageRanges(text, target.pageCount)
  const pages = 'pages' in parsed ? parsed.pages : []
  const canRemove = pages.length > 0 && pages.length < target.pageCount

  return (
    <Dialog open onOpenChange={(_event, data) => !data.open && closePageDialogs()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Extract pages</DialogTitle>
          <DialogContent className={styles.content}>
            <Field
              label="Pages to extract"
              hint={`This document has ${target.pageCount} ${target.pageCount === 1 ? 'page' : 'pages'}. Enter pages or ranges, like 1-3, 5.`}
              validationState={'error' in parsed ? 'error' : 'none'}
              validationMessage={'error' in parsed ? parsed.error : undefined}
            >
              <Input value={text} onChange={(_event, data) => setText(data.value)} autoFocus />
            </Field>
            <Checkbox
              label="Also delete these pages from the original"
              checked={remove && canRemove}
              disabled={!canRemove}
              onChange={(_event, data) => setRemove(data.checked === true)}
            />
            <Text size={200} className={styles.muted}>
              The extracted pages open in a new tab. Save that file to keep them.
            </Text>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={closePageDialogs}>
              Cancel
            </Button>
            <Button
              appearance="primary"
              disabled={pages.length === 0}
              onClick={() => {
                closePageDialogs()
                void extractToNewTab(tabId, pages, remove && canRemove)
              }}
            >
              Extract
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}

// --- Split ------------------------------------------------------------------

type SplitMode = 'every' | 'ranges' | 'each'

function SplitDialog(): React.JSX.Element | null {
  const styles = useStyles()
  const tabId = usePageDialogs((s) => s.splitTab)
  const target = useTarget(tabId)
  const [mode, setMode] = useState<SplitMode>('every')
  const [every, setEvery] = useState('1')
  const [ranges, setRanges] = useState('')
  const [prefix, setPrefix] = useState('')

  useEffect(() => {
    if (!target) return
    setMode('every')
    setEvery(String(Math.max(1, Math.ceil(target.pageCount / 2))))
    setRanges('')
    setPrefix(baseName(target.name))
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId])

  const plan = useMemo((): { groups: number[][] } | { error: string } => {
    if (!target) return { groups: [] }
    const count = target.pageCount
    if (mode === 'each') return { groups: Array.from({ length: count }, (_, i) => [i]) }
    if (mode === 'every') {
      const size = Number(every)
      if (!Number.isInteger(size) || size < 1) return { error: 'Enter a whole number, 1 or higher.' }
      const groups: number[][] = []
      for (let start = 0; start < count; start += size) {
        groups.push(Array.from({ length: Math.min(size, count - start) }, (_, i) => start + i))
      }
      return { groups }
    }
    const groups: number[][] = []
    for (const part of ranges.split(',')) {
      const parsed = parsePageRanges(part, count)
      if ('error' in parsed) return { error: ranges.trim() === '' ? 'Enter page ranges separated by commas, one per file. Example: 1-3, 4-10.' : parsed.error }
      groups.push(parsed.pages)
    }
    return { groups }
  }, [target, mode, every, ranges])

  if (!tabId || !target) return null
  const valid = 'groups' in plan && plan.groups.length > 0 && prefix.trim() !== ''
  const fileCount = 'groups' in plan ? plan.groups.length : 0

  return (
    <Dialog open onOpenChange={(_event, data) => !data.open && closePageDialogs()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Split document</DialogTitle>
          <DialogContent className={styles.content}>
            <RadioGroup value={mode} onChange={(_event, data) => setMode(data.value as SplitMode)}>
              <Radio value="every" label="Every set number of pages" />
              <Radio value="ranges" label="By page ranges (one file per range)" />
              <Radio value="each" label="Each page as its own file" />
            </RadioGroup>
            {mode === 'every' && (
              <Field label="Pages per file" validationState={'error' in plan ? 'error' : 'none'} validationMessage={'error' in plan ? plan.error : undefined}>
                <Input type="number" min={1} value={every} onChange={(_event, data) => setEvery(data.value)} />
              </Field>
            )}
            {mode === 'ranges' && (
              <Field
                label="Page ranges"
                hint={`This document has ${target.pageCount} ${target.pageCount === 1 ? 'page' : 'pages'}. Each comma-separated range becomes a file.`}
                validationState={'error' in plan ? 'error' : 'none'}
                validationMessage={'error' in plan ? plan.error : undefined}
              >
                <Input value={ranges} placeholder="1-3, 4-10, 11" onChange={(_event, data) => setRanges(data.value)} />
              </Field>
            )}
            <Field label="File name prefix">
              <Input value={prefix} onChange={(_event, data) => setPrefix(data.value)} />
            </Field>
            <Text size={200} className={styles.muted}>
              {valid ? `This creates ${fileCount} ${fileCount === 1 ? 'file' : 'files'}. You’ll choose the folder next.` : ' '}
            </Text>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={closePageDialogs}>
              Cancel
            </Button>
            <Button
              appearance="primary"
              disabled={!valid}
              onClick={() => {
                if (!('groups' in plan)) return
                closePageDialogs()
                void splitToFolder(tabId, plan.groups, prefix.trim())
              }}
            >
              Split…
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}

// --- Insert -----------------------------------------------------------------

type InsertWhere = 'start' | 'end' | 'before' | 'after'

function InsertDialog(): React.JSX.Element | null {
  const styles = useStyles()
  const request = usePageDialogs((s) => s.insert)
  const target = useTarget(request?.tabId ?? null)
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null)
  const [password, setPassword] = useState('')
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'password' | 'error'; count: number; message?: string }>({
    status: 'loading',
    count: 0
  })
  const [range, setRange] = useState('')
  const [where, setWhere] = useState<InsertWhere>('end')

  const probe = (data: ArrayBuffer, secret: string): void => {
    setState({ status: 'loading', count: 0 })
    countPages(data, secret).then(
      (count) => {
        setState({ status: 'ready', count })
        setRange(request?.replace ? `1-${Math.min(count, request.replace.length)}` : `1-${count}`)
      },
      (error: unknown) => {
        if (error instanceof PdfError && (error.code === 'password-required' || error.code === 'wrong-password')) {
          setState({ status: 'password', count: 0, message: error.code === 'wrong-password' ? 'That password isn’t correct. Try again.' : undefined })
        } else {
          setState({ status: 'error', count: 0, message: `Couldn’t read this file. ${error instanceof Error ? error.message : String(error)}` })
        }
      }
    )
  }

  useEffect(() => {
    if (!request || !target) return
    const data = request.file.data.slice().buffer
    setBytes(data)
    setPassword('')
    setWhere(target.selection.length > 0 ? 'after' : 'end')
    probe(data, '')
    // Start over only when a different file is chosen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request])

  if (!request || !target) return null
  const parsed = state.status === 'ready' ? parsePageRanges(range, state.count) : null
  const pages = parsed && 'pages' in parsed ? parsed.pages : []
  const hasSelection = target.selection.length > 0
  const replace = request.replace ?? []
  const replacing = request.replace !== undefined
  const mismatch = replacing && pages.length > 0 && pages.length !== replace.length

  const insertionPoint = (): number => {
    if (where === 'start') return 0
    if (where === 'before') return target.selection[0] ?? 0
    if (where === 'after') return (target.selection[target.selection.length - 1] ?? target.pageCount - 1) + 1
    return target.pageCount
  }

  return (
    <Dialog open onOpenChange={(_event, data) => !data.open && closePageDialogs()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{request.replace !== undefined ? 'Replace pages' : 'Insert pages'}</DialogTitle>
          <DialogContent className={styles.content}>
            <Text>
              From <strong>{request.file.name}</strong>
            </Text>
            {state.status === 'loading' && <Spinner size="tiny" label="Reading the file…" />}
            {state.status === 'error' && <Text style={{ color: tokens.colorPaletteRedForeground1 }}>{state.message}</Text>}
            {state.status === 'password' && (
              <Field label="Enter the password for this file" validationState={state.message ? 'error' : 'none'} validationMessage={state.message}>
                <Input
                  type="password"
                  value={password}
                  autoFocus
                  onChange={(_event, data) => setPassword(data.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && bytes) probe(bytes, password)
                  }}
                  contentAfter={
                    <Button size="small" appearance="transparent" onClick={() => bytes && probe(bytes, password)}>
                      Unlock
                    </Button>
                  }
                />
              </Field>
            )}
            {state.status === 'ready' && (
              <>
                <Field
                  label={replacing ? 'Replacement pages' : 'Pages to insert'}
                  hint={
                    replacing
                      ? `The file has ${state.count} ${state.count === 1 ? 'page' : 'pages'}. Choose ${replace.length} ${replace.length === 1 ? 'page' : 'pages'} to replace page${replace.length === 1 ? '' : 's'} ${formatPageRanges(replace)}.`
                      : `The file has ${state.count} ${state.count === 1 ? 'page' : 'pages'}.`
                  }
                  validationState={(parsed && 'error' in parsed) || mismatch ? 'error' : 'none'}
                  validationMessage={parsed && 'error' in parsed ? parsed.error : mismatch ? `Choose exactly ${replace?.length} ${replace?.length === 1 ? 'page' : 'pages'}.` : undefined}
                >
                  <Input value={range} onChange={(_event, data) => setRange(data.value)} />
                </Field>
                {!replacing && (
                  <Field label="Position">
                    <Select value={where} onChange={(_event, data) => setWhere(data.value as InsertWhere)}>
                      {hasSelection && <option value="after">After page {target.selection[target.selection.length - 1] + 1}</option>}
                      {hasSelection && <option value="before">Before page {target.selection[0] + 1}</option>}
                      <option value="start">At the start</option>
                      <option value="end">At the end</option>
                    </Select>
                  </Field>
                )}
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={closePageDialogs}>
              Cancel
            </Button>
            <Button
              appearance="primary"
              disabled={state.status !== 'ready' || pages.length === 0 || !bytes || (replacing && pages.length !== replace.length)}
              onClick={() => {
                if (!bytes) return
                const at = insertionPoint()
                closePageDialogs()
                if (replacing) void replacePagesFromFile(request.tabId, { data: bytes, password }, pages, replace)
                else void insertPagesFromFile(request.tabId, { data: bytes, password }, pages, at)
              }}
            >
              {replacing ? 'Replace' : 'Insert'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}

/** The dialogs of the page tools. Only the one that was asked for is showing. */
export function PageDialogs(): React.JSX.Element {
  return (
    <>
      <ExtractDialog />
      <SplitDialog />
      <InsertDialog />
    </>
  )
}
