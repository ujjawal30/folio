import { Button, Menu, MenuList, MenuPopover, MenuTrigger } from '@fluentui/react-components'
import { Add16Regular, Navigation20Regular } from '@fluentui/react-icons'
import { CREATE_MENU, MAIN_MENU } from '../commands/menus'
import { useCommandContext } from '../commands/registry'
import { MenuTree } from './MenuTree'

/** The "Menu" button at the left of the title bar: every command, in Acrobat's order. */
export function MainMenu(): React.JSX.Element {
  const ctx = useCommandContext()
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Button className="no-drag" appearance="subtle" size="small" icon={<Navigation20Regular />} aria-label="Menu">
          Menu
        </Button>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          <MenuTree nodes={MAIN_MENU} ctx={ctx} />
        </MenuList>
      </MenuPopover>
    </Menu>
  )
}

/** The "+ Create" button next to the tabs. */
export function CreateButton(): React.JSX.Element {
  const ctx = useCommandContext()
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Button className="no-drag" appearance="outline" size="small" icon={<Add16Regular />}>
          Create
        </Button>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          <MenuTree nodes={CREATE_MENU} ctx={ctx} />
        </MenuList>
      </MenuPopover>
    </Menu>
  )
}
