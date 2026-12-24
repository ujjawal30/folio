import { useState } from 'react'
import { Button, makeStyles, mergeClasses, ProgressBar, Text, tokens } from '@fluentui/react-components'
import { ArrowDownload24Regular, Document20Regular, FolderOpen20Regular } from '@fluentui/react-icons'
import type { OpenedFile, RecentFile } from '@shared/ipc'
import { toolById } from '@shared/tools'
import { formatOpened } from '../home/format'
import { useWorkspace } from '../store/workspace'
import { surfaces } from '../theme/surfaces'
import { motion, radius } from '../theme/tokens'
import { Eyebrow, IconTile } from '../ui/index'
import { ToolIcon } from './toolIcons'
import { isExternalFileDrag } from '../shell/fileDrag'

/**
 * The pieces every task page is built from: a header that says what the task is, a large target for the file
 * it works on (drop one, browse, or pick a recent one), and a progress row. The six wizards share them through
 * `wizards/WizardKit.tsx`, and a tool opened with no file uses them on its landing page.
 */

/** The paths of the PDF files in a drop. */
export function droppedPaths(event: React.DragEvent): string[] {
  return [...(event.dataTransfer?.files ?? [])].map((file) => window.api.pathForFile(file)).filter((path) => path.toLowerCase().endsWith('.pdf'))
}

/** Reads the files at these paths; a file that cannot be read is left out. */
export async function readPaths(paths: string[]): Promise<OpenedFile[]> {
  const files = await Promise.all(paths.map((path) => window.api.readFile(path)))
  return files.filter((file): file is OpenedFile => !!file)
}

type DropHandlerProps = Pick<React.HTMLAttributes<HTMLElement>, 'onDragOver' | 'onDragEnter' | 'onDragLeave' | 'onDrop'> & {
  'data-drop-scope'?: 'true'
}

/**
 * Props that make an element accept dropped external files, stopping `drop` from bubbling to the window-level
 * document opener and marking the element as a local drop scope.
 */
export function fileDropProps(onFiles: (files: File[]) => void, onActive?: (active: boolean) => void, disabled?: boolean): DropHandlerProps {
  const hasFiles = (event: React.DragEvent): boolean => !disabled && isExternalFileDrag(event.dataTransfer)
  return {
    'data-drop-scope': 'true',
    onDragEnter: (event) => {
      if (hasFiles(event)) onActive?.(true)
    },
    onDragOver: (event) => {
      if (hasFiles(event)) event.preventDefault()
    },
    onDragLeave: (event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onActive?.(false)
    },
    onDrop: (event) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      event.stopPropagation()
      onActive?.(false)
      const files = [...(event.dataTransfer?.files ?? [])]
      if (files.length > 0) onFiles(files)
    }
  }
}

/**
 * Props that make an element take dropped PDF files. The drop stops there, so the window's own handler (which opens a
 * dropped file as a document) does not also act on it.
 */
export function dropProps(onPaths: (paths: string[]) => void, onActive?: (active: boolean) => void, disabled?: boolean): DropHandlerProps {
  return fileDropProps(
    (files) => {
      const paths = files.map((file) => window.api.pathForFile(file)).filter((path) => path.toLowerCase().endsWith('.pdf'))
      if (paths.length > 0) {
        onPaths(paths)
        if (paths.length < files.length) {
          useWorkspace.getState().notify('warning', 'Some files weren’t added. Only PDF files can be used here.')
        }
      } else {
        useWorkspace.getState().notify('warning', 'Only PDF files can be used here.')
      }
    },
    onActive,
    disabled
  )
}

const useStyles = makeStyles({
  header: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM, minWidth: 0 },
  headerText: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  oneLine: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  muted: { color: tokens.colorNeutralForeground3 },
  target: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingVerticalS,
    padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXXL}`,
    textAlign: 'center',
    borderRadius: radius.hero,
    border: `2px dashed ${tokens.colorNeutralStroke1}`,
    backgroundColor: surfaces.card,
    transitionProperty: 'background-color, border',
    transitionDuration: motion.fast
  },
  targetOver: { border: `2px dashed ${tokens.colorBrandStroke1}`, backgroundColor: surfaces.selected },
  actions: { display: 'flex', gap: tokens.spacingHorizontalS, marginTop: tokens.spacingVerticalS },
  recentList: { display: 'flex', flexDirection: 'column', gap: '2px', width: '100%' },
  recent: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    width: '100%',
    boxSizing: 'border-box',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    border: 'none',
    borderRadius: radius.control,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground1,
    fontFamily: 'inherit',
    fontSize: tokens.fontSizeBase300,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: surfaces.hover }
  },
  recentText: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 },
  progress: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, width: '100%' }
})

/** What the task is: its icon in the tool's colour, its name and a line saying what it does. */
export function TaskHeader({ toolId, title, description }: { toolId?: string; title: string; description?: string }): React.JSX.Element {
  const styles = useStyles()
  const tool = toolId ? toolById(toolId) : undefined
  return (
    <div className={styles.header}>
      {tool && (
        <IconTile color={tool.accent} size={40}>
          <ToolIcon id={tool.id} />
        </IconTile>
      )}
      <div className={styles.headerText}>
        <Text weight="semibold" size={500} className={styles.oneLine}>
          {title}
        </Text>
        {(description ?? tool?.description) && (
          <Text size={200} className={mergeClasses(styles.oneLine, styles.muted)}>
            {description ?? tool?.description}
          </Text>
        )}
      </div>
    </div>
  )
}

/**
 * The large target for the file a task works on: drop a PDF on it, or Browse. `children` sits under the buttons (the
 * recent files, a note). Dropping calls `onPaths`; Browse calls `onBrowse`.
 */
export function DropTarget({
  title = 'Drop a PDF here',
  description,
  browseLabel = 'Choose a file',
  onPaths,
  onBrowse,
  children
}: {
  title?: string
  description?: string
  browseLabel?: string
  onPaths: (paths: string[]) => void
  onBrowse: () => void
  children?: React.ReactNode
}): React.JSX.Element {
  const styles = useStyles()
  const [over, setOver] = useState(false)
  return (
    <div className={mergeClasses(styles.target, over && styles.targetOver)} data-frame="drop-zone" {...dropProps(onPaths, setOver)}>
      <IconTile round size={56}>
        <ArrowDownload24Regular />
      </IconTile>
      <Text as="h2" size={500} weight="semibold" style={{ margin: 0 }}>
        {title}
      </Text>
      {description && (
        <Text size={300} className={styles.muted}>
          {description}
        </Text>
      )}
      <div className={styles.actions}>
        <Button appearance="primary" size="large" icon={<FolderOpen20Regular />} onClick={onBrowse}>
          {browseLabel}
        </Button>
      </div>
      {children}
    </div>
  )
}

/** The files opened lately, to pick one instead of browsing. */
export function RecentPicker({ limit = 6, onPick }: { limit?: number; onPick: (file: RecentFile) => void }): React.JSX.Element | null {
  const styles = useStyles()
  const recents = useWorkspace((s) => s.recents)
  const shown = [...recents].sort((a, b) => b.openedAt - a.openedAt).slice(0, limit)
  if (shown.length === 0) return null
  return (
    <div className={styles.recentList} data-frame="recent-picker">
      <Eyebrow>Or choose a recent file</Eyebrow>
      {shown.map((file) => (
        <button key={file.path} type="button" className={styles.recent} data-recent={file.path} onClick={() => onPick(file)}>
          <Document20Regular />
          <span className={styles.recentText}>
            <Text className={styles.oneLine}>{file.name}</Text>
            <Text size={200} className={mergeClasses(styles.oneLine, styles.muted)}>
              {formatOpened(file.openedAt)}
            </Text>
          </span>
        </button>
      ))}
    </div>
  )
}

/** A line saying what is being done, over a moving bar. */
export function ProgressRow({ label }: { label: string }): React.JSX.Element {
  const styles = useStyles()
  return (
    <div className={styles.progress} role="status" aria-live="polite">
      <Text size={200} className={styles.muted}>
        {label}
      </Text>
      <ProgressBar thickness="medium" />
    </div>
  )
}
