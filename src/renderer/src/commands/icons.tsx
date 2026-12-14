import {
  ArrowSwap20Regular,
  ArrowRotateClockwise20Regular,
  ArrowRotateCounterclockwise20Regular,
  Delete20Regular,
  Archive20Regular,
  Certificate20Regular,
  BookOpen20Regular,
  FolderZip20Regular,
  FullScreenMaximize20Regular,
  Grid20Regular,
  Headphones20Regular,
  Hexagon20Regular,
  Image20Regular,
  ImageMultiple20Regular,
  Pentagon20Regular,
  SlideText20Regular,
  Table20Regular,
  Document20Regular,
  DocumentAdd20Regular,
  DocumentArrowRight20Regular,
  DocumentOnePage20Regular,
  DocumentOnePageAdd20Regular,
  DocumentArrowUp20Regular,
  DocumentSearch20Regular,
  DocumentText20Regular,
  DocumentSignature20Regular,
  DocumentSplitHint20Regular,
  EyeOff20Regular,
  Broom20Regular,
  LockClosed20Regular,
  Ruler20Regular,
  Scan20Regular,
  Search20Regular,
  ShieldCheckmark20Regular,
  TextAddT20Regular,
  CursorClick20Regular,
  TextAlignLeft20Regular
} from '@fluentui/react-icons'
import { toolById } from '@shared/tools'
import { hasToolIcon, ToolIcon } from '../tools/toolIcons'

const ICONS: Record<string, React.ComponentType> = {
  'pages.rotateCw': ArrowRotateClockwise20Regular,
  'pages.rotateCcw': ArrowRotateCounterclockwise20Regular,
  'pages.delete': Delete20Regular,
  'pages.extract': DocumentArrowUp20Regular,
  'pages.insertFromFile': DocumentAdd20Regular,
  'pages.replace': ArrowSwap20Regular,
  'pages.insertBlank': DocumentOnePage20Regular,
  'pages.split': DocumentSplitHint20Regular,
  'pages.organize': Grid20Regular,
  'edit.text': CursorClick20Regular,
  'edit.addText': TextAddT20Regular,
  'edit.image': Image20Regular,
  'edit.find': Search20Regular,
  'export.word': DocumentText20Regular,
  'export.powerpoint': SlideText20Regular,
  'export.excel': Table20Regular,
  'export.images': ImageMultiple20Regular,
  'export.text': TextAlignLeft20Regular,
  'save.reduced': FolderZip20Regular,
  'save.pdfa': Archive20Regular,
  'protect.password': LockClosed20Regular,
  'protect.sanitize': Broom20Regular,
  'redact.mark': EyeOff20Regular,
  'redact.find': DocumentSearch20Regular,
  'redact.apply': ShieldCheckmark20Regular,
  'sign.digital': Certificate20Regular,
  'sign.validate': ShieldCheckmark20Regular,
  'esign.fill': DocumentSignature20Regular,
  'measure.distance': Ruler20Regular,
  'measure.perimeter': Pentagon20Regular,
  'measure.area': Hexagon20Regular,
  'create.fromFile': DocumentArrowRight20Regular,
  'create.blank': DocumentOnePageAdd20Regular,
  'create.scan': Scan20Regular,
  'view.readAloud': Headphones20Regular,
  'view.readMode': BookOpen20Regular,
  'view.fullScreen': FullScreenMaximize20Regular
}

/** Whether a command has an icon of its own (or, for `tool.<id>`, its tool does): the fallback page does not count. */
export function hasCommandIcon(command: string): boolean {
  if (command.startsWith('tool.')) return hasToolIcon(command.slice(5))
  return command in ICONS
}

/** The icon for a command: its own, or its tool's for a `tool.<id>` command. */
export function CommandIcon({ command }: { command: string }): React.JSX.Element {
  if (command.startsWith('tool.')) {
    const tool = toolById(command.slice(5))
    if (tool) return <ToolIcon id={tool.id} />
  }
  const Icon = ICONS[command] ?? Document20Regular
  return <Icon />
}
