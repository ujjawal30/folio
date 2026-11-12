import { Menu, MenuDivider, MenuItem, MenuList, MenuPopover, MenuTrigger } from '@fluentui/react-components'
import type { MenuNode } from '../commands/menus'
import { getCommand, isEnabled, runCommand, type CommandContext } from '../commands/registry'
import { openPaths } from '../store/actions'

const MAX_RECENTS = 10

/** Draws menu data as Fluent menu items, asking the command registry for each item's label, shortcut and state. */
export function MenuTree({ nodes, ctx }: { nodes: MenuNode[]; ctx: CommandContext }): React.JSX.Element {
  return (
    <>
      {nodes.map((node, index) => {
        switch (node.kind) {
          case 'divider':
            return <MenuDivider key={`divider-${index}`} />
          case 'item': {
            const command = getCommand(node.command)
            if (!command) return null
            return (
              <MenuItem
                key={node.command + index}
                secondaryContent={command.shortcut}
                disabled={!isEnabled(command, ctx)}
                onClick={() => runCommand(node.command, ctx)}
              >
                {node.label ?? command.label}
              </MenuItem>
            )
          }
          case 'recents':
            return (
              <Menu key={`recents-${index}`}>
                <MenuTrigger disableButtonEnhancement>
                  <MenuItem disabled={ctx.recents.length === 0}>{node.label}</MenuItem>
                </MenuTrigger>
                <MenuPopover>
                  <MenuList>
                    {ctx.recents.slice(0, MAX_RECENTS).map((recent) => (
                      <MenuItem key={recent.path} onClick={() => void openPaths([recent.path])}>
                        {recent.name}
                      </MenuItem>
                    ))}
                  </MenuList>
                </MenuPopover>
              </Menu>
            )
          case 'submenu':
            return (
              <Menu key={`${node.label}-${index}`}>
                <MenuTrigger disableButtonEnhancement>
                  <MenuItem>{node.label}</MenuItem>
                </MenuTrigger>
                <MenuPopover>
                  <MenuList>
                    <MenuTree nodes={node.items} ctx={ctx} />
                  </MenuList>
                </MenuPopover>
              </Menu>
            )
        }
      })}
    </>
  )
}
