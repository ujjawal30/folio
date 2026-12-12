import { Fragment, useMemo } from 'react'
import { Button, makeStyles, mergeClasses, Spinner, Text, tokens, Tooltip } from '@fluentui/react-components'
import { ArrowDownload16Regular } from '@fluentui/react-icons'
import { parseReleaseNotes, type InlineNode, type ReleaseNoteBlock } from '@shared/releaseNotes'
import { useSettings } from '../store/preferences'
import { closeUpdateSheet, openUpdateSheet, restartToUpdate, useUpdates } from '../store/updates'
import { surfaces } from '../theme/surfaces'
import { radius } from '../theme/tokens'
import { Sheet } from '../ui/index'

const useStyles = makeStyles({
  // The icon sits in a 20px box around a 16px glyph that has about 3px of empty space of its own, so with equal
  // padding the arrow looks about 5px further from the left edge than the text is from the right.
  button: { paddingLeft: `calc(${tokens.spacingHorizontalS} - 5px)` },
  notes: {
    marginTop: tokens.spacingVerticalM,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    maxHeight: '220px',
    overflowY: 'auto',
    overflowWrap: 'anywhere',
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground1,
    border: `1px solid ${surfaces.stroke}`,
    borderRadius: radius.control
  },
  headingMajor: {
    margin: 0,
    marginTop: tokens.spacingVerticalM,
    marginBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold
  },
  headingMinor: {
    margin: 0,
    marginTop: tokens.spacingVerticalS,
    marginBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightSemibold
  },
  firstBlock: { marginTop: 0 },
  paragraph: { margin: 0, marginBottom: tokens.spacingVerticalS },
  tightParagraph: { margin: 0, marginBottom: tokens.spacingVerticalXS },
  list: { margin: 0, marginBottom: tokens.spacingVerticalS, paddingLeft: '18px' },
  nestedList: { margin: 0, marginTop: tokens.spacingVerticalXXS, paddingLeft: '18px' },
  listItemSpacing: { marginTop: tokens.spacingVerticalXXS },
  lastBlock: { marginBottom: 0 },
  strong: { fontWeight: tokens.fontWeightSemibold },
  inlineCode: {
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: '0.92em',
    backgroundColor: surfaces.canvas,
    padding: '1px 4px',
    borderRadius: '4px'
  },
  codeBlock: {
    margin: 0,
    marginBottom: tokens.spacingVerticalS,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    backgroundColor: surfaces.canvas,
    borderRadius: '4px',
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase100,
    whiteSpace: 'pre',
    overflowX: 'auto'
  },
  blockquote: {
    margin: 0,
    marginBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalS,
    borderLeft: `2px solid ${surfaces.stroke}`,
    color: tokens.colorNeutralForeground3
  },
  hr: {
    border: 'none',
    borderTop: `1px solid ${surfaces.stroke}`,
    margin: `${tokens.spacingVerticalS} 0`
  },
  link: {
    color: tokens.colorBrandForegroundLink,
    textDecoration: 'none',
    ':hover': { textDecoration: 'underline' }
  },
  muted: { color: tokens.colorNeutralForeground3 },
  gap: { marginTop: tokens.spacingVerticalS }
})

function renderInline(nodes: InlineNode[], styles: ReturnType<typeof useStyles>): React.ReactNode {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text':
        return <Fragment key={index}>{node.text}</Fragment>
      case 'break':
        return <br key={index} />
      case 'strong':
        return (
          <strong key={index} className={styles.strong}>
            {renderInline(node.children, styles)}
          </strong>
        )
      case 'em':
        return <em key={index}>{renderInline(node.children, styles)}</em>
      case 'del':
        return <del key={index}>{renderInline(node.children, styles)}</del>
      case 'code':
        return (
          <code key={index} className={styles.inlineCode}>
            {node.text}
          </code>
        )
      case 'link':
        return (
          <a key={index} href={node.href} target="_blank" rel="noreferrer" className={styles.link}>
            {renderInline(node.children, styles)}
          </a>
        )
    }
  })
}

function renderBlock(
  block: ReleaseNoteBlock,
  key: number,
  styles: ReturnType<typeof useStyles>,
  context: 'root' | 'nested',
  isFirst: boolean,
  isLast: boolean
): React.ReactNode {
  switch (block.type) {
    case 'heading': {
      const HeadingTag = (`h${Math.min(6, Math.max(1, block.level))}`) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
      const cls = mergeClasses(
        block.level <= 2 ? styles.headingMajor : styles.headingMinor,
        isFirst && styles.firstBlock,
        isLast && styles.lastBlock
      )
      return (
        <HeadingTag key={key} className={cls}>
          {renderInline(block.children, styles)}
        </HeadingTag>
      )
    }
    case 'paragraph':
      return (
        <p
          key={key}
          className={mergeClasses(
            context === 'nested' ? styles.tightParagraph : styles.paragraph,
            isLast && styles.lastBlock
          )}
        >
          {renderInline(block.children, styles)}
        </p>
      )
    case 'list': {
      const ListTag = block.ordered ? 'ol' : 'ul'
      const listCls = mergeClasses(
        context === 'nested' ? styles.nestedList : styles.list,
        context === 'root' && isLast && styles.lastBlock
      )
      return (
        <ListTag key={key} start={block.ordered && block.start !== 1 ? block.start : undefined} className={listCls}>
          {block.items.map((item, itemIdx) => (
            <li key={itemIdx} className={itemIdx > 0 ? styles.listItemSpacing : undefined}>
              {item.children.map((child, childIdx) => {
                const childIsFirst = childIdx === 0
                const childIsLast = childIdx === item.children.length - 1
                if (child.type === 'paragraph' && childIsFirst && (childIsLast || item.children[1]?.type === 'list')) {
                  return <Fragment key={childIdx}>{renderInline(child.children, styles)}</Fragment>
                }
                return renderBlock(child, childIdx, styles, 'nested', childIsFirst, childIsLast)
              })}
            </li>
          ))}
        </ListTag>
      )
    }
    case 'blockquote':
      return (
        <blockquote key={key} className={mergeClasses(styles.blockquote, isLast && styles.lastBlock)}>
          {renderBlocks(block.children, styles, 'nested')}
        </blockquote>
      )
    case 'code':
      return (
        <pre key={key} className={mergeClasses(styles.codeBlock, isLast && styles.lastBlock)}>
          <code>{block.code}</code>
        </pre>
      )
    case 'hr':
      return <hr key={key} className={styles.hr} />
  }
}

function renderBlocks(
  blocks: ReleaseNoteBlock[],
  styles: ReturnType<typeof useStyles>,
  context: 'root' | 'nested' = 'root'
): React.ReactNode {
  return blocks.map((block, index) => renderBlock(block, index, styles, context, index === 0, index === blocks.length - 1))
}

/**
 * The title bar's "Update" button. It shows only once a new version is downloaded and waiting for a restart, and
 * stays until the user restarts (or quits, which installs it).
 */
export function UpdateButton(): React.JSX.Element | null {
  const styles = useStyles()
  const status = useUpdates((s) => s.status)
  if (status?.phase !== 'ready') return null
  return (
    <Tooltip content={`Folio ${status?.version ?? ''} is ready. Restart to install it.`} relationship="description">
      <Button
        className={mergeClasses('no-drag', styles.button)}
        appearance="primary"
        size="small"
        icon={<ArrowDownload16Regular />}
        aria-label={`Update ready: restart to install Folio ${status?.version ?? ''}`.trim()}
        data-update-button
        onClick={openUpdateSheet}
      >
        Update
      </Button>
    </Tooltip>
  )
}

/** "Update ready": restart now or later. Later still installs the update when the app is next closed. */
export function UpdateDialog(): React.JSX.Element {
  const styles = useStyles()
  const status = useUpdates((s) => s.status)
  const open = useUpdates((s) => s.sheetOpen)
  const restarting = useUpdates((s) => s.restarting)
  const restoreSession = useSettings((s) => s.settings.restoreSession)
  const version = status?.version ?? ''
  const blocks = useMemo(() => (status?.notes ? parseReleaseNotes(status.notes) : []), [status?.notes])

  return (
    <Sheet
      open={open && status?.phase === 'ready'}
      onClose={closeUpdateSheet}
      title="Update ready"
      size="sm"
      actions={
        <>
          <Button appearance="primary" disabled={restarting} icon={restarting ? <Spinner size="extra-tiny" /> : undefined} onClick={() => void restartToUpdate()} data-update-restart>
            Restart now
          </Button>
          <Button appearance="subtle" onClick={closeUpdateSheet} data-update-later>
            Later
          </Button>
        </>
      }
    >
      <Text block>
        Folio {version} is downloaded. Restart to finish installing.
      </Text>
      <Text block size={200} className={`${styles.muted} ${styles.gap}`}>
        You’re on {status?.current}. If you choose Later, Folio installs the update when you close it.
        {restoreSession ? ' Your open files reopen after the restart.' : ''} Folio asks you first if any file has unsaved changes.
      </Text>
      {blocks.length > 0 && (
        <>
          <Text block weight="semibold" className={styles.gap}>
            What’s new
          </Text>
          <div className={styles.notes} data-update-notes tabIndex={0} aria-label="What’s new">
            {renderBlocks(blocks, styles)}
          </div>
        </>
      )}
    </Sheet>
  )
}
