import { useEffect, useRef, useState } from 'react'
import {
  Button,
  Input,
  makeStyles,
  Spinner,
  Text,
  ToggleButton,
  tokens,
  Tooltip
} from '@fluentui/react-components'
import {
  ArrowDown20Regular,
  ArrowUp20Regular,
  Dismiss20Regular,
  Search20Regular
} from '@fluentui/react-icons'
import { closeSearch, runSearch, stepMatch } from '../store/actions'
import { useWorkspace } from '../store/workspace'

const useStyles = makeStyles({
  bar: {
    position: 'absolute',
    top: tokens.spacingVerticalS,
    right: '24px',
    zIndex: 10,
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    padding: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    boxShadow: tokens.shadow16
  },
  input: { width: '220px' },
  count: { minWidth: '72px', textAlign: 'center', color: tokens.colorNeutralForeground2 }
})

const TYPING_DELAY_MS = 250

export function SearchBar({ tabId }: { tabId: string }): React.JSX.Element | null {
  const styles = useStyles()
  const search = useWorkspace((s) => s.views[tabId]?.search)
  const inputRef = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined)

  const focusNonce = search?.focusNonce ?? 0
  useEffect(() => {
    if (focusNonce > 0) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [focusNonce])

  useEffect(() => {
    // Opening from the command bar's box carries its text over.
    if (search) setText(search.open ? search.query : '')
  }, [search?.open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => clearTimeout(typing.current), [])

  if (!search?.open) return null

  const change = (value: string): void => {
    setText(value)
    clearTimeout(typing.current)
    typing.current = setTimeout(() => runSearch(tabId, value, search.matchCase), TYPING_DELAY_MS)
  }

  let status = ''
  if (search.running) status = 'Searching…'
  else if (search.query.length > 0 && search.matches.length === 0) status = 'No results found'
  else if (search.matches.length > 0) {
    status = `${search.current + 1} of ${search.matches.length}${search.truncated ? '+' : ''}`
  }

  return (
    <div className={styles.bar} role="search" aria-label="Find in document">
      <Input
        ref={inputRef}
        className={styles.input}
        size="small"
        value={text}
        placeholder="Find in document"
        contentBefore={<Search20Regular />}
        contentAfter={search.running ? <Spinner size="extra-tiny" /> : undefined}
        onChange={(_event, data) => change(data.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            // Run immediately if the user pressed Enter before the typing delay elapsed.
            if (text !== search.query) {
              clearTimeout(typing.current)
              runSearch(tabId, text, search.matchCase)
            } else {
              stepMatch(tabId, event.shiftKey ? -1 : 1)
            }
          } else if (event.key === 'Escape') {
            closeSearch(tabId)
          }
        }}
      />
      <Text className={styles.count} size={200}>
        {status}
      </Text>
      <Tooltip content="Match case" relationship="label">
        <ToggleButton
          size="small"
          appearance="subtle"
          aria-label="Match case"
          checked={search.matchCase}
          onClick={() => runSearch(tabId, text, !search.matchCase)}
        >
          Aa
        </ToggleButton>
      </Tooltip>
      <Tooltip content="Previous match (Shift+Enter)" relationship="label">
        <Button
          size="small"
          appearance="subtle"
          icon={<ArrowUp20Regular />}
          disabled={search.matches.length === 0}
          onClick={() => stepMatch(tabId, -1)}
        />
      </Tooltip>
      <Tooltip content="Next match (Enter)" relationship="label">
        <Button
          size="small"
          appearance="subtle"
          icon={<ArrowDown20Regular />}
          disabled={search.matches.length === 0}
          onClick={() => stepMatch(tabId, 1)}
        />
      </Tooltip>
      <Tooltip content="Close (Esc)" relationship="label">
        <Button size="small" appearance="subtle" icon={<Dismiss20Regular />} onClick={() => closeSearch(tabId)} />
      </Tooltip>
    </div>
  )
}
