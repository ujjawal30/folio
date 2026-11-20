import {
  ArrowMinimize20Regular,
  ArrowRight20Regular,
  Attach20Regular,
  Broom20Regular,
  Calendar20Regular,
  Checkmark20Regular,
  Circle20Filled,
  Circle20Regular,
  Comment20Regular,
  CommentNote20Regular,
  Cursor20Regular,
  Dismiss20Regular,
  DocumentHeaderFooter20Regular,
  Drop20Regular,
  Eraser20Regular,
  Headphones20Regular,
  HandLeft20Regular,
  Highlight20Regular,
  Line20Regular,
  Link20Regular,
  LockClosed20Regular,
  NumberSymbol20Regular,
  PaintBucket20Regular,
  Pen20Regular,
  BookOpen20Regular,
  RectangleLandscape20Regular,
  ScreenCut20Regular,
  Search20Regular,
  Signature20Regular,
  Square20Regular,
  FullScreenMaximize20Regular,
  Subtract20Regular,
  Tag20Regular,
  TextEditStyle20Regular,
  TextStrikethrough20Regular,
  TextT20Regular,
  TextUnderline20Regular,
  ZoomIn20Regular
} from '@fluentui/react-icons'
import type { PanelFormId } from '@shared/tools'
import { getCommand } from '../commands/registry'
import type { ModeEntry } from '../commands/modes'
import { CommandIcon } from '../commands/icons'
import type { ToolId } from './markupTools'
import type { ViewToolAction } from './toolActions'

const TOOL_ICONS: Partial<Record<ToolId, React.ReactElement>> = {
  note: <Comment20Regular />,
  textbox: <CommentNote20Regular />,
  highlight: <Highlight20Regular />,
  underline: <TextUnderline20Regular />,
  strikeout: <TextStrikethrough20Regular />,
  squiggly: <TextEditStyle20Regular />,
  pen: <Pen20Regular />,
  line: <Line20Regular />,
  arrow: <ArrowRight20Regular />,
  rectangle: <Square20Regular />,
  ellipse: <Circle20Regular />,
  stamp: <Tag20Regular />,
  'fs-text': <TextT20Regular />,
  'fs-cross': <Dismiss20Regular />,
  'fs-check': <Checkmark20Regular />,
  'fs-dot': <Circle20Filled />,
  'fs-rect': <RectangleLandscape20Regular />,
  'fs-line': <Subtract20Regular />,
  'fs-date': <Calendar20Regular />,
  'fs-signature': <Signature20Regular />,
  'fs-initials': <TextT20Regular />
}

const VIEW_ICONS: Record<ViewToolAction, React.ReactElement> = {
  select: <Cursor20Regular />,
  pan: <HandLeft20Regular />,
  zoom: <ZoomIn20Regular />,
  snapshot: <ScreenCut20Regular />
}

const FORM_ICONS: Record<PanelFormId, React.ReactElement> = {
  'header-footer': <DocumentHeaderFooter20Regular />,
  watermark: <Drop20Regular />,
  bates: <NumberSymbol20Regular />,
  link: <Link20Regular />,
  button: <RectangleLandscape20Regular />,
  attach: <Attach20Regular />,
  background: <PaintBucket20Regular />,
  compress: <ArrowMinimize20Regular />,
  stamp: <Tag20Regular />,
  protect: <LockClosed20Regular />,
  sanitize: <Broom20Regular />,
  'redact-find': <Search20Regular />,
  'redact-apply': <Eraser20Regular />
}

/** Icons for the commands that `commands/icons.tsx` has none for. */
const EXTRA_COMMAND_ICONS: Record<string, React.ReactElement> = {
  'view.readAloud': <Headphones20Regular />,
  'view.readMode': <BookOpen20Regular />,
  'view.fullScreen': <FullScreenMaximize20Regular />
}

/** The icon of an entry of a mode's toolbar. */
export function entryIcon(entry: ModeEntry): React.ReactElement {
  switch (entry.kind) {
    case 'command':
      return EXTRA_COMMAND_ICONS[entry.id] ?? <CommandIcon command={entry.id} />
    case 'page-tool':
      return TOOL_ICONS[entry.tool] ?? <Square20Regular />
    case 'view-tool':
      return VIEW_ICONS[entry.action]
    case 'form':
      return FORM_ICONS[entry.form]
  }
}

/** The name of an entry: a command's own label (without a trailing ellipsis) or the label the table gives it. */
export function entryLabel(entry: ModeEntry): string {
  if (entry.kind === 'command') return (getCommand(entry.id)?.label ?? entry.id).replace(/…$/, '')
  return entry.label
}

/** A stable key for an entry, also written on its button as `data-entry` (the tests use it to find every entry of a mode). */
export function entryKey(entry: ModeEntry): string {
  switch (entry.kind) {
    case 'command':
      return `command:${entry.id}`
    case 'page-tool':
      return `tool:${entry.tool}`
    case 'view-tool':
      return `view:${entry.action}`
    case 'form':
      return `form:${entry.form}`
  }
}
