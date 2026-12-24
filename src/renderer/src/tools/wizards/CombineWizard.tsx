import { useEffect, useRef, useState } from 'react'
import {
  Button,
  Divider,
  Field,
  Input,
  makeStyles,
  mergeClasses,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Spinner,
  Text,
  tokens,
  Tooltip
} from '@fluentui/react-components'
import {
  ArrowDown20Regular,
  ArrowUp20Regular,
  Delete20Regular,
  DocumentAdd20Regular,
  DocumentText48Regular,
  Grid20Regular,
  TextBulletListLtr20Regular
} from '@fluentui/react-icons'
import { getEngine } from '../../engine/pdfiumEngine'
import { PdfError } from '../../engine/types'
import { combineIntoNewTab, countPages, parsePageRanges } from '../../store/pages'
import { takeIntent } from '../../store/wizards'
import { ProgressRow, readPaths } from '../TaskKit'
import { useWorkspace } from '../../store/workspace'
import { surfaces } from '../../theme/surfaces'
import { Muted, WizardPage } from './WizardKit'

interface Entry {
  id: string
  name: string
  data: ArrayBuffer
  password: string
  status: 'loading' | 'ready' | 'password' | 'error'
  pageCount: number
  range: string
  message?: string
}

const useStyles = makeStyles({
  empty: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', gap: tokens.spacingVerticalL, padding: `${tokens.spacingVerticalXXXL} ${tokens.spacingHorizontalXXL}`, textAlign: 'center' },
  emptyIcon: { width: '56px', height: '56px', color: tokens.colorNeutralForeground3 },
  buttons: { display: 'flex', gap: tokens.spacingHorizontalS },
  toolbarDivider: { flexGrow: 0, height: '20px', margin: `0 ${tokens.spacingHorizontalXS}` },
  body: { padding: tokens.spacingHorizontalXXL, maxWidth: '1100px', width: '100%', boxSizing: 'border-box', margin: '0 auto' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: tokens.spacingHorizontalL },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: surfaces.card,
    border: `1px solid ${surfaces.stroke}`,
    cursor: 'pointer'
  },
  cardPick: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: tokens.spacingVerticalS,
    padding: 0,
    border: 'none',
    backgroundColor: 'transparent',
    color: 'inherit',
    fontFamily: 'inherit',
    textAlign: 'left',
    cursor: 'pointer'
  },
  cardIcon: { alignSelf: 'center', width: '48px', height: '48px', color: tokens.colorNeutralForeground3 },
  selected: { outline: `2px solid ${tokens.colorBrandStroke1}`, outlineOffset: '-1px' },
  list: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  row: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) 200px',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: surfaces.card,
    border: `1px solid ${surfaces.stroke}`,
    cursor: 'pointer'
  },
  rowPick: {
    display: 'grid',
    gridTemplateColumns: '28px minmax(0, 1fr)',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    minWidth: 0,
    padding: 0,
    border: 'none',
    backgroundColor: 'transparent',
    color: 'inherit',
    fontFamily: 'inherit',
    textAlign: 'left',
    cursor: 'pointer'
  },
  name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  password: { gridColumn: '1 / span 2' },
  passwordRow: { display: 'flex', alignItems: 'flex-start', gap: tokens.spacingHorizontalS },
  passwordField: { flex: 1, minWidth: 0 },
  summary: { padding: `${tokens.spacingVerticalM} 0` }
})

/** Combine files: a list (or grid) of files in the order they will be joined, then one Combine button. */
export function CombineWizard({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const [entries, setEntries] = useState<Entry[]>([])
  const [passwords, setPasswords] = useState<Record<string, string>>({})
  const [mode, setMode] = useState<'grid' | 'list'>('list')
  const [selected, setSelected] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const started = useRef(false)

  const probe = (entry: { id: string; data: ArrayBuffer }, password: string): void => {
    setEntries((list) => list.map((e) => (e.id === entry.id ? { ...e, password, status: 'loading', message: undefined } : e)))
    countPages(entry.data, password).then(
      (pageCount) => {
        setPasswords((current) => {
          const { [entry.id]: _cleared, ...rest } = current
          return rest
        })
        setEntries((list) => list.map((e) => (e.id === entry.id ? { ...e, password, status: 'ready', pageCount } : e)))
      },
      (error: unknown) => {
        const needsPassword = error instanceof PdfError && (error.code === 'password-required' || error.code === 'wrong-password')
        setEntries((list) =>
          list.map((e) =>
            e.id === entry.id
              ? {
                  ...e,
                  password,
                  status: needsPassword ? 'password' : 'error',
                  message: error instanceof PdfError && error.code === 'wrong-password' ? 'That password isn’t correct. Try again.' : error instanceof Error && !needsPassword ? error.message : undefined
                }
              : e
          )
        )
      }
    )
  }

  const addEntries = (items: { name: string; data: ArrayBuffer; password: string }[]): void => {
    const added: Entry[] = items.map((item) => ({ id: crypto.randomUUID(), ...item, status: 'loading', pageCount: 0, range: '' }))
    setEntries((list) => [...list, ...added])
    for (const entry of added) probe(entry, entry.password)
  }

  // Files asked for when the page was opened (Combine from an open document).
  useEffect(() => {
    if (started.current) return
    started.current = true
    const intent = takeIntent(tabId)
    if (intent.seed.length > 0) addEntries(intent.seed)
  }, [tabId])

  const addFromDisk = async (): Promise<void> => {
    const files = await window.api.openFileDialog()
    addEntries(files.map((file) => ({ name: file.name, data: file.data.slice().buffer, password: '' })))
  }

  const addOpen = async (): Promise<void> => {
    const { documents } = useWorkspace.getState()
    const items: { name: string; data: ArrayBuffer; password: string }[] = []
    for (const info of Object.values(documents)) {
      items.push({ name: info.name, data: await getEngine().save(info.engineId), password: info.password })
    }
    if (items.length === 0) useWorkspace.getState().notify('info', 'There are no open files to add.')
    else addEntries(items)
  }

  const move = (delta: -1 | 1): void =>
    setEntries((list) => {
      const index = list.findIndex((e) => e.id === selected)
      const target = index + delta
      if (index < 0 || target < 0 || target >= list.length) return list
      const next = [...list]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })

  const remove = (): void => {
    if (!selected) return
    setEntries((list) => list.filter((e) => e.id !== selected))
    setPasswords((current) => {
      const { [selected]: _removed, ...rest } = current
      return rest
    })
    setSelected(null)
  }

  const update = (id: string, patch: Partial<Entry>): void => setEntries((list) => list.map((e) => (e.id === id ? { ...e, ...patch } : e)))

  const parsed = entries.map((entry) => (entry.status === 'ready' && entry.range.trim() !== '' ? parsePageRanges(entry.range, entry.pageCount) : null))
  const allReady = entries.length >= 2 && entries.every((e, i) => e.status === 'ready' && !(parsed[i] && 'error' in parsed[i]!))
  const total = entries.reduce((sum, entry, i) => sum + (parsed[i] && 'pages' in parsed[i]! ? parsed[i]!.pages.length : entry.pageCount), 0)
  const selectedIndex = entries.findIndex((e) => e.id === selected)

  const combine = async (): Promise<void> => {
    setWorking(true)
    const ok = await combineIntoNewTab(
      entries.map((entry, i) => ({ data: entry.data, password: entry.password, pages: parsed[i] && 'pages' in parsed[i]! ? parsed[i]!.pages : undefined }))
    )
    setWorking(false)
    if (ok) useWorkspace.getState().closeTab(tabId)
  }

  const toolbar = (
    <>
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <Button appearance="subtle" icon={<DocumentAdd20Regular />} disabled={working}>
            Add files
          </Button>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem onClick={() => void addFromDisk()}>Choose files…</MenuItem>
            <MenuItem onClick={() => void addOpen()}>Add open files</MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
      <Tooltip content="Remove the selected file" relationship="label">
        <Button appearance="subtle" icon={<Delete20Regular />} disabled={working || selectedIndex < 0} aria-label="Remove the selected file" onClick={remove} />
      </Tooltip>
      <Divider vertical className={styles.toolbarDivider} />
      <Tooltip content="Grid view" relationship="label">
        <Button appearance={mode === 'grid' ? 'primary' : 'subtle'} icon={<Grid20Regular />} aria-label="Grid view" aria-pressed={mode === 'grid'} onClick={() => setMode('grid')} />
      </Tooltip>
      <Tooltip content="List view" relationship="label">
        <Button appearance={mode === 'list' ? 'primary' : 'subtle'} icon={<TextBulletListLtr20Regular />} aria-label="List view" aria-pressed={mode === 'list'} onClick={() => setMode('list')} />
      </Tooltip>
      <Divider vertical className={styles.toolbarDivider} />
      <Button appearance="subtle" icon={<ArrowUp20Regular />} disabled={working || selectedIndex <= 0} onClick={() => move(-1)}>
        Move up
      </Button>
      <Button appearance="subtle" icon={<ArrowDown20Regular />} disabled={working || selectedIndex < 0 || selectedIndex >= entries.length - 1} onClick={() => move(1)}>
        Move down
      </Button>
    </>
  )

  const status = (entry: Entry): string =>
    entry.status === 'loading' ? 'Reading…' : entry.status === 'ready' ? `${entry.pageCount} ${entry.pageCount === 1 ? 'page' : 'pages'}` : entry.status === 'password' ? 'Password protected' : (entry.message ?? 'Couldn’t be read')

  const rangeField = (entry: Entry, i: number): React.JSX.Element => (
    <Field validationState={parsed[i] && 'error' in parsed[i]! ? 'error' : 'none'} validationMessage={parsed[i] && 'error' in parsed[i]! ? (parsed[i] as { error: string }).error : undefined}>
      <Input
        size="small"
        value={entry.range}
        disabled={working || entry.status !== 'ready'}
        placeholder="All pages"
        aria-label={`Pages to use from ${entry.name}`}
        onClick={(event) => event.stopPropagation()}
        onChange={(_event, data) => update(entry.id, { range: data.value })}
      />
    </Field>
  )

  const passwordRow = (entry: Entry): React.JSX.Element | null => {
    if (entry.status !== 'password') return null
    const draft = passwords[entry.id] ?? ''
    const submit = (): void => {
      if (!working && draft !== '') probe(entry, draft)
    }
    return (
      <div className={styles.password} onClick={(event) => event.stopPropagation()}>
        <div className={styles.passwordRow}>
          <Field className={styles.passwordField} validationState={entry.message ? 'error' : 'none'} validationMessage={entry.message}>
            <Input
              size="small"
              type="password"
              value={draft}
              disabled={working}
              placeholder="Password"
              aria-label={`Password for ${entry.name}`}
              onChange={(_event, data) => setPasswords((current) => ({ ...current, [entry.id]: data.value }))}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submit()
              }}
            />
          </Field>
          <Button size="small" disabled={working || draft === ''} onClick={submit}>
            Unlock
          </Button>
        </div>
      </div>
    )
  }

  return (
    <WizardPage
      tabId={tabId}
      title="Combine files"
      onDropPaths={(paths) => {
        if (!working) {
          void readPaths(paths).then((files) => addEntries(files.map((file) => ({ name: file.name, data: file.data.slice().buffer, password: '' }))))
        }
      }}
      toolbar={toolbar}
      actions={
        <Button appearance="primary" disabled={!allReady || working} icon={working ? <Spinner size="tiny" /> : undefined} onClick={() => void combine()}>
          Combine
        </Button>
      }
    >
      {entries.length === 0 ? (
        <div className={styles.empty}>
          <DocumentText48Regular className={styles.emptyIcon} />
          <Text size={400}>
            Add the PDFs you want to combine.
            <br />
            You can also add files that are already open.
          </Text>
          <div className={styles.buttons}>
            <Button disabled={working} onClick={() => void addOpen()}>
              Add open files
            </Button>
            <Button appearance="primary" disabled={working} onClick={() => void addFromDisk()}>
              Add files
            </Button>
          </div>
        </div>
      ) : (
        <div className={styles.body}>
          {mode === 'list' ? (
            <div className={styles.list}>
              {entries.map((entry, i) => (
                <div key={entry.id} className={mergeClasses(styles.row, entry.id === selected && styles.selected)} onClick={() => setSelected(entry.id)}>
                  <button type="button" className={styles.rowPick} aria-pressed={entry.id === selected} aria-label={`Select ${entry.name}`} onClick={() => setSelected(entry.id)}>
                    <Text className={styles.name}>{i + 1}</Text>
                    <span style={{ minWidth: 0 }}>
                      <Text block className={styles.name} title={entry.name}>
                        {entry.name}
                      </Text>
                      <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                        {status(entry)}
                      </Text>
                    </span>
                  </button>
                  {rangeField(entry, i)}
                  {passwordRow(entry)}
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.grid}>
              {entries.map((entry, i) => (
                <div key={entry.id} className={mergeClasses(styles.card, entry.id === selected && styles.selected)} onClick={() => setSelected(entry.id)}>
                  <button type="button" className={styles.cardPick} aria-pressed={entry.id === selected} aria-label={`Select ${entry.name}`} onClick={() => setSelected(entry.id)}>
                    <DocumentText48Regular className={styles.cardIcon} />
                    <Text weight="semibold" className={styles.name} title={entry.name}>
                      {i + 1}. {entry.name}
                    </Text>
                    <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
                      {status(entry)}
                    </Text>
                  </button>
                  {rangeField(entry, i)}
                  {passwordRow(entry)}
                </div>
              ))}
            </div>
          )}
          <div className={styles.summary}>
            {working && <ProgressRow label="Combining the files…" />}
            <Muted align="left">{allReady ? `The combined document will have ${total} ${total === 1 ? 'page' : 'pages'}. It opens in a new tab.` : entries.length < 2 ? 'Add at least two files.' : 'Fix the files marked above to continue.'}</Muted>
          </div>
        </div>
      )}
    </WizardPage>
  )
}
