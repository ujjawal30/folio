import { useEffect, useMemo, useState } from 'react'
import { Button, Input, makeStyles, Text, tokens } from '@fluentui/react-components'
import { Search20Regular } from '@fluentui/react-icons'
import { allCommands } from '../commands/registry'
import { comboOf, defaultShortcutOf, isRebindable, rebind } from '../commands/shortcutOverrides'
import { shortcutRows } from '../palette/shortcuts'
import { useSettings } from '../store/preferences'
import { surfaces } from '../theme/surfaces'
import { radius } from '../theme/tokens'
import { InfoBar, Kbd } from '../ui/index'

/** Both action slots (Change, Reset) share one width, so a "Fixed" row lines up under the Reset column. */
const ACTION_WIDTH = 68

const useStyles = makeStyles({
  list: { display: 'flex', flexDirection: 'column', border: `1px solid ${surfaces.stroke}`, borderRadius: radius.control, overflow: 'hidden' },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    minHeight: '40px',
    padding: `0 ${tokens.spacingHorizontalM}`,
    borderBottom: `1px solid ${surfaces.stroke}`,
    ':last-child': { borderBottom: 'none' }
  },
  label: { flex: 1, minWidth: 0 },
  keys: { minWidth: '140px', display: 'flex', justifyContent: 'flex-end' },
  recording: { color: tokens.colorBrandForeground1 },
  fixed: { color: tokens.colorNeutralForeground3 },
  changed: { color: tokens.colorBrandForeground1 },
  head: { display: 'flex', gap: tokens.spacingHorizontalM, alignItems: 'center', justifyContent: 'space-between' },
  note: { color: tokens.colorNeutralForeground3 }
})

/**
 * The keyboard shortcuts: every command that has one, searchable, with a key to change each. A new combo is taken by
 * pressing it; one that is reserved or already used by another command is refused with the reason. The changes are
 * saved with the settings and written onto the registry, so menus, tooltips and the palette show them at once.
 */
export function ShortcutsSection(): React.JSX.Element {
  const styles = useStyles()
  const overrides = useSettings((s) => s.settings.shortcuts)
  const [query, setQuery] = useState('')
  const [recording, setRecording] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  // While a combo is being taken, every key goes here and nowhere else (the window's own handler would run Ctrl+O).
  useEffect(() => {
    if (!recording) return
    const onKey = (event: KeyboardEvent): void => {
      event.preventDefault()
      event.stopImmediatePropagation()
      const combo = comboOf(event)
      if (!combo) return
      if (combo === 'Esc') {
        setRecording(null)
        setProblem(null)
        return
      }
      const refused = rebind(recording, combo)
      setProblem(refused)
      if (!refused) setRecording(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [recording])

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return allCommands()
      .filter((command) => defaultShortcutOf(command.id))
      .map((command) => ({ id: command.id, label: command.label.replace(/…$/, ''), keys: command.shortcut ?? '', rebindable: isRebindable(command.id) }))
      .filter((row) => !needle || row.label.toLowerCase().includes(needle) || row.keys.toLowerCase().includes(needle))
    // The overrides change what each command's shortcut reads, so they are a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, overrides])

  const fixed = shortcutRows().filter((row) => !allCommands().some((command) => command.shortcut === row.keys && command.label.replace(/…$/, '') === row.label))

  return (
    <div data-setting="shortcuts">
      <div className={styles.head}>
        <Input
          contentBefore={<Search20Regular />}
          placeholder="Search shortcuts"
          aria-label="Search shortcuts"
          value={query}
          onChange={(_event, data) => setQuery(data.value)}
          style={{ minWidth: 260 }}
        />
        <Button size="small" disabled={Object.keys(overrides).length === 0} onClick={() => useSettings.getState().set({ shortcuts: {} })}>
          Reset all shortcuts
        </Button>
      </div>
      {problem && (
        <div style={{ marginTop: tokens.spacingVerticalM }}>
          <InfoBar intent="warning" title={problem} />
        </div>
      )}
      <div className={styles.list} style={{ marginTop: tokens.spacingVerticalM }} role="list">
        {rows.map((row) => {
          const isRecording = recording === row.id
          const changed = row.id in overrides
          return (
            <div key={row.id} className={styles.row} role="listitem" data-command={row.id} data-keys={row.keys}>
              <Text className={styles.label}>{row.label}</Text>
              <span className={styles.keys}>
                {isRecording ? (
                  <Text className={styles.recording}>Press the new keys (Esc to cancel)…</Text>
                ) : (
                  <span className={changed ? styles.changed : undefined}>
                    <Kbd keys={row.keys} />
                  </span>
                )}
              </span>
              {row.rebindable ? (
                <>
                  <Button
                    size="small"
                    style={{ width: ACTION_WIDTH }}
                    appearance={isRecording ? 'primary' : 'subtle'}
                    aria-label={isRecording ? `Cancel changing shortcut for ${row.label}` : `Change shortcut for ${row.label}`}
                    onClick={() => {
                      setProblem(null)
                      setRecording(isRecording ? null : row.id)
                    }}
                  >
                    {isRecording ? 'Cancel' : 'Change'}
                  </Button>
                  <Button size="small" style={{ width: ACTION_WIDTH }} appearance="subtle" disabled={!changed} onClick={() => rebind(row.id, null)} aria-label={`Reset ${row.label} to its default shortcut`}>
                    Reset
                  </Button>
                </>
              ) : (
                <>
                  <span style={{ width: ACTION_WIDTH }} aria-hidden />
                  <Text size={200} className={styles.fixed} style={{ width: ACTION_WIDTH, textAlign: 'center' }}>
                    Fixed
                  </Text>
                </>
              )}
            </div>
          )
        })}
        {rows.length === 0 && (
          <div className={styles.row}>
            <Text className={styles.note}>No shortcuts match “{query}”</Text>
          </div>
        )}
      </div>
      <Text size={200} className={styles.note} block style={{ marginTop: tokens.spacingVerticalM }}>
        Some keys are reserved ({fixed.map((row) => row.keys).slice(0, 6).join(', ')} and others) and can’t be assigned to commands. Press ? anywhere to see all shortcuts.
      </Text>
    </div>
  )
}
