import { useMemo, useState } from 'react'
import { Button, Input, makeStyles, Text, tokens } from '@fluentui/react-components'
import { Search16Regular } from '@fluentui/react-icons'
import { closeShortcuts, usePalette } from '../store/palette'
import { Kbd, Sheet } from '../ui/index'
import { scoreAny } from './match'
import { shortcutRows } from './shortcuts'

const useStyles = makeStyles({
  body: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, maxHeight: '60vh', overflowY: 'auto', paddingRight: tokens.spacingHorizontalS },
  group: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS },
  heading: { color: tokens.colorNeutralForeground3, textTransform: 'uppercase', letterSpacing: '0.06em' },
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacingHorizontalL, padding: `${tokens.spacingVerticalXXS} 0` },
  label: { minWidth: 0 }
})

const ORDER = ['Modes and tools', 'File', 'Edit', 'View', 'Pages', 'Window', 'Protect', 'Forms and signing', 'Annotate', 'Convert', 'Tools', 'Help', 'Other']

function Rows(): React.JSX.Element {
  const styles = useStyles()
  const [query, setQuery] = useState('')
  const rows = useMemo(() => shortcutRows(), [])
  const shown = rows.filter((row) => scoreAny([row.label, row.keys, row.group], query) > 0)
  const groups = ORDER.map((group) => ({ group, rows: shown.filter((row) => row.group === group) })).filter((entry) => entry.rows.length > 0)
  return (
    <>
      <Input contentBefore={<Search16Regular />} placeholder="Search shortcuts" aria-label="Search shortcuts" value={query} onChange={(_event, data) => setQuery(data.value)} />
      <div className={styles.body} data-frame="shortcuts-list">
        {groups.map(({ group, rows: inGroup }) => (
          <section key={group} className={styles.group} aria-label={group}>
            <Text size={200} weight="semibold" className={styles.heading}>
              {group}
            </Text>
            {inGroup.map((row) => (
              <div key={`${row.keys}|${row.label}`} className={styles.row} data-shortcut={row.keys}>
                <Text className={styles.label}>{row.label}</Text>
                <Kbd keys={row.keys} />
              </div>
            ))}
          </section>
        ))}
        {groups.length === 0 && <Text>No matching shortcuts</Text>}
      </div>
    </>
  )
}

/** Every keyboard shortcut in the app, searchable (Ctrl+/ or ?). Read from the command registry, so it stays in step with the app. */
export function ShortcutsOverlay(): React.JSX.Element {
  const open = usePalette((s) => s.shortcutsOpen)
  return (
    <Sheet
      open={open}
      onClose={closeShortcuts}
      title="Keyboard shortcuts"
      size="md"
      actions={
        <Button appearance="primary" onClick={closeShortcuts}>
          Close
        </Button>
      }
    >
      {open && <Rows />}
    </Sheet>
  )
}
