import { Button, makeStyles, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Text, tokens } from '@fluentui/react-components'
import { MoreHorizontal20Regular } from '@fluentui/react-icons'
import { activate } from '../shell/keys'
import { TOOL_CATEGORIES, visibleTools, type ToolCategory } from '@shared/tools'
import { startTool } from '../store/actions'
import { useQuickActions } from '../store/quickActions'
import { useWorkspace } from '../store/workspace'
import { Card, IconTile, SectionHeader } from '../ui/index'
import { ToolIcon } from './toolIcons'

const useStyles = makeStyles({
  section: { marginTop: tokens.spacingVerticalXXXL, ':first-child': { marginTop: 0 } },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: tokens.spacingHorizontalM },
  // One tool: its coloured icon, its name and what it does. The whole card opens the tool; the menu holds the extras.
  card: {
    position: 'relative',
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalM,
    padding: tokens.spacingHorizontalL,
    borderRadius: tokens.borderRadiusXLarge,
    ':hover .tool-card-menu': { opacity: 1 },
    ':focus-within .tool-card-menu': { opacity: 1 }
  },
  text: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS, minWidth: 0, flex: 1, paddingRight: tokens.spacingHorizontalS },
  title: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  description: {
    color: tokens.colorNeutralForeground3,
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden'
  },
  menu: { position: 'absolute', top: tokens.spacingVerticalS, right: tokens.spacingHorizontalS, opacity: 0, transitionProperty: 'opacity', transitionDuration: tokens.durationFast },
  empty: { color: tokens.colorNeutralForeground3, padding: tokens.spacingVerticalXXL, textAlign: 'center' }
})

/**
 * The tool library on the Home page, grouped as Acrobat groups it. `category` limits it to one group;
 * a search `query` looks through every group instead.
 */
export function AllToolsPage({ category, query }: { category?: ToolCategory; query: string }): React.JSX.Element {
  const styles = useStyles()
  const quickIds = useQuickActions((s) => s.ids)
  const toggleQuick = useQuickActions((s) => s.toggle)
  const notify = useWorkspace((s) => s.notify)
  const needle = query.trim().toLowerCase()
  const tools = visibleTools().filter((tool) =>
    needle === '' ? (category ? tool.category === category : true) : `${tool.title} ${tool.description}`.toLowerCase().includes(needle)
  )

  return (
    <div>
      {tools.length === 0 && <div className={styles.empty}>No tools match &ldquo;{query}&rdquo;</div>}
      {TOOL_CATEGORIES.map((group) => {
        const inGroup = tools.filter((tool) => tool.category === group.id)
        if (inGroup.length === 0) return null
        return (
          <section key={group.id} className={styles.section} aria-label={group.title}>
            {/* A single group is already named by the page title above it. */}
            {(needle !== '' || !category) && <SectionHeader title={group.title} count={inGroup.length} />}
            <div className={styles.grid}>
              {inGroup.map((tool) => (
                <Card
                  key={tool.id}
                  interactive
                  className={styles.card}
                  role="button"
                  tabIndex={0}
                  aria-label={`${tool.title}. ${tool.description}`}
                  onClick={() => void startTool(tool.id)}
                  onKeyDown={activate(() => void startTool(tool.id))}
                >
                  <IconTile color={tool.accent} size={44}>
                    <ToolIcon id={tool.id} />
                  </IconTile>
                  <span className={styles.text}>
                    <Text className={styles.title} weight="semibold">
                      {tool.title}
                    </Text>
                    <Text className={styles.description} size={200}>
                      {tool.description}
                    </Text>
                  </span>
                  <span className={`tool-card-menu ${styles.menu}`} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                    <Menu>
                      <MenuTrigger disableButtonEnhancement>
                        <Button size="small" appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label={`More options for ${tool.title}`} />
                      </MenuTrigger>
                      <MenuPopover>
                        <MenuList>
                          <MenuItem onClick={() => void startTool(tool.id)}>{tool.button}</MenuItem>
                          <MenuItem
                            onClick={() => {
                              if (!toggleQuick(tool.id)) notify('info', 'Home shows up to four quick tasks. Remove one to add another.')
                            }}
                          >
                            {quickIds.includes(tool.id) ? 'Remove from quick tasks' : 'Add to quick tasks'}
                          </MenuItem>
                        </MenuList>
                      </MenuPopover>
                    </Menu>
                  </span>
                </Card>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
