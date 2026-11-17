import { Button, makeStyles, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Text, tokens } from '@fluentui/react-components'
import { MoreHorizontal20Regular } from '@fluentui/react-icons'
import { activate } from '../shell/keys'
import { TOOL_CATEGORIES, visibleTools, type ToolCategory } from '@shared/tools'
import { startTool } from '../store/actions'
import { useQuickActions } from '../store/quickActions'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { ToolIcon } from './toolIcons'

const useStyles = makeStyles({
  section: { marginTop: tokens.spacingVerticalXXXL, ':first-child': { marginTop: 0 } },
  heading: { display: 'flex', alignItems: 'baseline', gap: tokens.spacingHorizontalS, margin: `0 0 ${tokens.spacingVerticalM}` },
  count: { color: tokens.colorNeutralForeground3 },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: tokens.spacingHorizontalM },
  // One tool: its coloured icon, its name and what it does. The whole card opens the tool; the menu holds the extras.
  card: {
    position: 'relative',
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalM,
    padding: tokens.spacingHorizontalL,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: surfaces.card,
    border: `1px solid ${surfaces.stroke}`,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover },
    ':active': { backgroundColor: surfaces.pressed },
    ':hover .tool-card-menu': { opacity: 1 },
    ':focus-within .tool-card-menu': { opacity: 1 }
  },
  icon: {
    flexShrink: 0,
    display: 'grid',
    placeItems: 'center',
    width: '44px',
    height: '44px',
    borderRadius: tokens.borderRadiusLarge,
    '& svg': { width: '26px', height: '26px' }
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
      {tools.length === 0 && <div className={styles.empty}>No tool matches &ldquo;{query}&rdquo;.</div>}
      {TOOL_CATEGORIES.map((group) => {
        const inGroup = tools.filter((tool) => tool.category === group.id)
        if (inGroup.length === 0) return null
        return (
          <section key={group.id} className={styles.section} aria-label={group.title}>
            {/* A single group is already named by the page title above it. */}
            {(needle !== '' || !category) && (
              <Text className={styles.heading} as="h3" weight="semibold" size={500}>
                {group.title}
                <Text className={styles.count} size={200} weight="regular">
                  {inGroup.length}
                </Text>
              </Text>
            )}
            <div className={styles.grid}>
              {inGroup.map((tool) => (
                <div
                  key={tool.id}
                  className={styles.card}
                  role="button"
                  tabIndex={0}
                  aria-label={`${tool.title}. ${tool.description}`}
                  onClick={() => void startTool(tool.id)}
                  onKeyDown={activate(() => void startTool(tool.id))}
                >
                  <span className={styles.icon} style={{ color: tool.accent, backgroundColor: `color-mix(in srgb, ${tool.accent} 16%, transparent)` }}>
                    <ToolIcon id={tool.id} />
                  </span>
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
                              if (!toggleQuick(tool.id)) notify('info', 'Home shows four quick actions. Remove one first.')
                            }}
                          >
                            {quickIds.includes(tool.id) ? 'Remove from Home quick actions' : 'Add to Home quick actions'}
                          </MenuItem>
                        </MenuList>
                      </MenuPopover>
                    </Menu>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
