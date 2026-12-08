import { makeStyles, Text, tokens } from '@fluentui/react-components'
import { formatPageRanges } from '../../store/pages'
import { useWorkspace } from '../../store/workspace'
import { CheckOption, FormSection, Segmented } from '../../ui/index'

const useStyles = makeStyles({
  field: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  none: { color: tokens.colorNeutralForeground3 }
})

type Kind = 'custom' | 'all' | 'odd' | 'even'

const every = (selection: number[], count: number, test: (index: number) => boolean): boolean => {
  const wanted = Array.from({ length: count }, (_, i) => i).filter(test)
  return wanted.length > 0 && wanted.length === selection.length && wanted.every((page, i) => selection[i] === page)
}

/**
 * The top of the Organize pages panel: which pages are chosen, the one-click page options and Insert and Replace.
 * With no document open it shows the same controls, greyed out.
 */
export function OrganizePanelOptions({ tabId, hasDocument }: { tabId: string; hasDocument: boolean }): React.JSX.Element {
  const styles = useStyles()
  const view = useWorkspace((s) => s.views[tabId])
  const count = useWorkspace((s) => s.documents[tabId]?.pageCount ?? 0)
  const patchView = useWorkspace((s) => s.patchView)

  const live = hasDocument && !!view?.organize
  const selection = live ? view!.pageSelection : []
  const chosen = selection.length > 0

  const kind: Kind = every(selection, count, () => true) ? 'all' : every(selection, count, (i) => i % 2 === 0) ? 'odd' : every(selection, count, (i) => i % 2 === 1) ? 'even' : 'custom'
  const customLabel = !chosen ? 'No pages selected' : selection.length === 1 ? `Page ${selection[0] + 1}` : `Pages ${formatPageRanges(selection)}`

  const choose = (next: Kind): void => {
    if (next === 'custom') return
    const pages = Array.from({ length: count }, (_, i) => i).filter((i) => next === 'all' || (next === 'odd' ? i % 2 === 0 : i % 2 === 1))
    patchView(tabId, { pageSelection: pages })
  }

  return (
    <>
      <FormSection title="Pages selected" description="Rotate, delete, insert, replace, extract and split are on the toolbar and act on these pages." last>
        <div className={styles.field}>
          <Text weight="semibold" size={300} className={chosen ? undefined : styles.none} role="status" aria-label="Pages selected">
            {live ? customLabel : 'No pages selected'}
          </Text>
          <Segmented
            fill
            label="Select pages"
            disabled={!live}
            items={[
              { label: 'All pages', text: 'All', pressed: kind === 'all', onClick: () => choose('all') },
              { label: 'Odd pages', text: 'Odd', pressed: kind === 'odd', onClick: () => choose('odd') },
              { label: 'Even pages', text: 'Even', pressed: kind === 'even', onClick: () => choose('even') }
            ]}
          />
          <CheckOption label="Enable multi page selection" disabled={!live} checked={view?.organizeMulti ?? false} onChange={(on) => patchView(tabId, { organizeMulti: on })} />
        </div>
      </FormSection>
    </>
  )
}
