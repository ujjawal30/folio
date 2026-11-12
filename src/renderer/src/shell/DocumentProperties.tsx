import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  makeStyles,
  tokens
} from '@fluentui/react-components'
import { isRestricted } from '../store/permissions'
import { useWorkspace, type DocumentInfo } from '../store/workspace'

const useStyles = makeStyles({
  table: {
    display: 'grid',
    gridTemplateColumns: 'max-content 1fr',
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalS,
    margin: 0
  },
  term: { color: tokens.colorNeutralForeground3 },
  value: { margin: 0, overflowWrap: 'anywhere' }
})

/** "D:20240131120000+05'30'" becomes a local date and time. */
export function formatPdfDate(raw: string | undefined): string | undefined {
  const match = raw?.match(/^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/)
  if (!match) return raw
  const [, year, month = '01', day = '01', hour = '00', minute = '00', second = '00'] = match
  const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second))
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleString()
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(value < 10 ? 2 : 1)} ${units[unit]}`
}

function pageSizeLabel(info: DocumentInfo): string {
  const first = info.pages[0]
  if (!first) return '—'
  const inches = (points: number): string => (points / 72).toFixed(2)
  const mm = (points: number): string => ((points / 72) * 25.4).toFixed(0)
  const same = info.pages.every((page) => page.width === first.width && page.height === first.height)
  const size = `${inches(first.width)} × ${inches(first.height)} in (${mm(first.width)} × ${mm(first.height)} mm)`
  return same ? size : `${size}, and other sizes`
}

export function DocumentProperties(): React.JSX.Element | null {
  const styles = useStyles()
  const tabId = useWorkspace((s) => s.propertiesTabId)
  const info = useWorkspace((s) => (s.propertiesTabId ? s.documents[s.propertiesTabId] : undefined))
  const setTab = useWorkspace((s) => s.setPropertiesTab)
  if (!tabId || !info) return null

  const rows: [string, string | undefined][] = [
    ['File name', info.name],
    ['Location', info.path],
    ['File size', formatBytes(info.fileSize)],
    ['Title', info.meta.Title],
    ['Author', info.meta.Author],
    ['Subject', info.meta.Subject],
    ['Keywords', info.meta.Keywords],
    ['Created', formatPdfDate(info.meta.CreationDate)],
    ['Modified', formatPdfDate(info.meta.ModDate)],
    ['Created with', info.meta.Creator],
    ['PDF producer', info.meta.Producer],
    ['Security', info.security.encrypted ? (isRestricted(info.security) ? 'Password protected, with restrictions' : 'Password protected') : undefined],
    ['Pages', String(info.pageCount)],
    ['Page size', pageSizeLabel(info)]
  ]

  return (
    <Dialog open onOpenChange={(_event, data) => !data.open && setTab(null)}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Document properties</DialogTitle>
          <DialogContent>
            <dl className={styles.table}>
              {rows
                .filter(([, value]) => value)
                .map(([label, value]) => (
                  <div key={label} style={{ display: 'contents' }}>
                    <dt className={styles.term}>{label}</dt>
                    <dd className={styles.value}>{value}</dd>
                  </div>
                ))}
            </dl>
          </DialogContent>
          <DialogActions>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="primary">Close</Button>
            </DialogTrigger>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
