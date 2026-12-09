import { Button, Divider, makeStyles, mergeClasses, Menu, MenuList, MenuPopover, MenuTrigger, tokens, Tooltip } from '@fluentui/react-components'
import { Add16Regular, Navigation20Regular } from '@fluentui/react-icons'
import { CREATE_MENU, MAIN_MENU, type MenuNode } from '../commands/menus'
import { useCommandContext } from '../commands/registry'
import { surfaces } from '../theme/surfaces'
import { layout } from '../theme/surfaces'
import { MenuTree } from './MenuTree'
import { ActivityButton } from './ActivityButton'
import { UpdateButton } from './UpdatePrompt'
import { AllTabsMenu, TabStrip } from './TabStrip'

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    alignItems: 'flex-end',
    height: `${layout.titleBarHeight}px`,
    flexShrink: 0,
    boxSizing: 'border-box',
    // Keep clear of the native minimise / maximise / close buttons: whatever the window reports as outside its title bar area.
    // Plus a little air, so the app's own buttons do not touch the window's minimise button.
    paddingRight: 'calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, calc(100vw - 138px)) + 8px)',
    paddingLeft: tokens.spacingHorizontalXS,
    gap: tokens.spacingHorizontalS,
    userSelect: 'none',
    backgroundColor: surfaces.titleBar
  },
  centred: { alignSelf: 'center', flexShrink: 0, display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  divider: { alignSelf: 'center', flexGrow: 0, flexShrink: 0 },
  grow: { flex: 1, minWidth: '24px', height: '100%' }
})

/** What the "+" button offers: a new tab (Home), opening a file, and the Create entries. */
const NEW_MENU: MenuNode[] = [
  { kind: 'item', command: 'window.newTab' },
  { kind: 'item', command: 'file.open' },
  { kind: 'divider' },
  ...CREATE_MENU
]

/**
 * The window's top row: the tabs (Home first, then pinned tabs, then documents), "+" for a new tab or
 * a new document, the all-tabs list, and the app menu at the right, clear of the native window buttons. The
 * empty stretch between the tabs and the buttons drags the window.
 */
export function TitleBar(): React.JSX.Element {
  const styles = useStyles()
  const ctx = useCommandContext()
  return (
    <header className={mergeClasses('drag-region', styles.bar)}>
      <TabStrip />
      <div className={styles.centred}>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Tooltip content="New tab or document" relationship="label">
              <Button className="no-drag" appearance="subtle" size="small" icon={<Add16Regular />} aria-label="New tab or document" />
            </Tooltip>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuTree nodes={NEW_MENU} ctx={ctx} />
            </MenuList>
          </MenuPopover>
        </Menu>
        <AllTabsMenu />
      </div>
      <div className={styles.grow} />
      <div className={styles.centred}>
        <UpdateButton />
        <ActivityButton />
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Tooltip content="Main menu" relationship="label">
              <Button className="no-drag" appearance="subtle" size="medium" icon={<Navigation20Regular />} aria-label="Main menu" />
            </Tooltip>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuTree nodes={MAIN_MENU} ctx={ctx} />
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>
      <Divider className={styles.divider} vertical />
    </header>
  )
}
