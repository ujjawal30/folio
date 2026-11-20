import { TabLayers } from './TabLayers'
import { TitleBar } from './TitleBar'

/**
 * The window shell: the title bar with its tabs, and one layer per tab (see FOLIO_REDESIGN_PLAN.md). Dialogs, notices
 * and the drop overlay are not part of it; `App` renders them.
 */
export function Shell(): React.JSX.Element {
  return (
    <div data-shell="v2" style={{ display: 'contents' }}>
      <TitleBar />
      <TabLayers />
    </div>
  )
}
