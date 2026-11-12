import { useState } from 'react'
import { Button, Input, makeStyles, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Text, tokens } from '@fluentui/react-components'
import { MoreHorizontal20Regular, Search20Regular } from '@fluentui/react-icons'
import { TOOL_CATEGORIES, visibleTools } from '@shared/tools'
import { startTool } from '../store/actions'
import { requestCloseTab } from '../store/edits'
import { useQuickActions } from '../store/quickActions'
import { useWorkspace } from '../store/workspace'
import { surfaces, layout } from '../theme/surfaces'
import { ToolIcon } from './toolIcons'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', height: '100%', backgroundColor: surfaces.canvas },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexShrink: 0,
    height: `${layout.commandBarHeight}px`,
    padding: `0 ${tokens.spacingHorizontalL}`,
    backgroundColor: surfaces.command,
    borderBottom: `1px solid ${surfaces.stroke}`
  },
  scroll: { flex: 1, minHeight: 0, overflowY: 'auto' },
  content: { maxWidth: '1000px', margin: '0 auto', padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalXXL} ${tokens.spacingVerticalXXXL}` },
  search: { width: '100%' },
  category: { display: 'block', margin: `${tokens.spacingVerticalXXL} 0 ${tokens.spacingVerticalM}` },
  row: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: tokens.spacingHorizontalL },
  buttons: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  tool: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacingVerticalS,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusLarge,
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  icon: {
    display: 'grid',
    placeItems: 'center',
    width: '64px',
    height: '64px',
    borderRadius: tokens.borderRadiusLarge,
    '& svg': { width: '40px', height: '40px' }
  },
  name: { textAlign: 'center' },
  empty: { color: tokens.colorNeutralForeground3, padding: tokens.spacingVerticalXXL, textAlign: 'center' }
})

/** Every tool, grouped as Acrobat groups them, with a box to find one by name. */
export function AllToolsPage({ tabId }: { tabId: string }): React.JSX.Element {
  const styles = useStyles()
  const [query, setQuery] = useState('')
  const quickIds = useQuickActions((s) => s.ids)
  const toggleQuick = useQuickActions((s) => s.toggle)
  const notify = useWorkspace((s) => s.notify)
  const needle = query.trim().toLowerCase()
  const tools = visibleTools().filter((tool) => needle === '' || `${tool.title} ${tool.description}`.toLowerCase().includes(needle))

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <Text weight="semibold" size={500}>
          All tools
        </Text>
        <Button appearance="outline" onClick={() => void requestCloseTab(tabId)}>
          Close
        </Button>
      </div>
      <div className={styles.scroll}>
        <div className={styles.content}>
          <Input
            className={styles.search}
            size="large"
            contentBefore={<Search20Regular />}
            placeholder="Find any tool"
            aria-label="Find any tool"
            value={query}
            onChange={(_event, data) => setQuery(data.value)}
          />
          {tools.length === 0 && <div className={styles.empty}>No tool matches &ldquo;{query}&rdquo;.</div>}
          {TOOL_CATEGORIES.map((category) => {
            const inCategory = tools.filter((tool) => tool.category === category.id)
            if (inCategory.length === 0) return null
            return (
              <section key={category.id}>
                <Text className={styles.category} weight="semibold" size={400}>
                  {category.title}
                </Text>
                <div className={styles.row}>
                  {inCategory.map((tool) => (
                    <div key={tool.id} className={styles.tool} onClick={() => void startTool(tool.id)} role="group" aria-label={tool.title}>
                      <span
                        className={styles.icon}
                        style={{ color: tool.accent, backgroundColor: `color-mix(in srgb, ${tool.accent} 14%, transparent)` }}
                      >
                        <ToolIcon id={tool.id} />
                      </span>
                      <Text className={styles.name}>{tool.title}</Text>
                      <div className={styles.buttons} onClick={(event) => event.stopPropagation()}>
                        <Button size="small" appearance="outline" onClick={() => void startTool(tool.id)}>
                          {tool.button}
                        </Button>
                        <Menu>
                          <MenuTrigger disableButtonEnhancement>
                            <Button size="small" appearance="outline" icon={<MoreHorizontal20Regular />} aria-label={`More options for ${tool.title}`} />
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
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      </div>
    </div>
  )
}
