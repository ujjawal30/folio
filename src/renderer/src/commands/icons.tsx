import {
  ArrowRotateClockwise20Regular,
  ArrowRotateCounterclockwise20Regular,
  Delete20Regular,
  Archive20Regular,
  Certificate20Regular,
  Eraser20Regular,
  Grid20Regular,
  Image20Regular,
  Pentagon20Filled,
  Pentagon20Regular,
  SlideText20Regular,
  Table20Regular,
  Document20Regular,
  DocumentAdd20Regular,
  DocumentOnePage20Regular,
  DocumentArrowUp20Regular,
  DocumentCheckmark20Regular,
  DocumentEdit20Regular,
  DocumentSignature20Regular,
  DocumentSplitHint20Regular,
  EyeOff20Regular,
  Broom20Regular,
  LockClosed20Regular,
  Ruler20Regular,
  Search20Regular,
  ShieldCheckmark20Regular,
  TextAddT20Regular,
  TextT20Regular,
} from '@fluentui/react-icons'
import { toolById } from '@shared/tools'
import { ToolIcon } from '../tools/toolIcons'

const ICONS: Record<string, React.ComponentType> = {
  'pages.rotateCw': ArrowRotateClockwise20Regular,
  'pages.rotateCcw': ArrowRotateCounterclockwise20Regular,
  'pages.delete': Delete20Regular,
  'pages.extract': DocumentArrowUp20Regular,
  'pages.insertFromFile': DocumentAdd20Regular,
  'pages.insertBlank': DocumentOnePage20Regular,
  'pages.split': DocumentSplitHint20Regular,
  'pages.organize': Grid20Regular,
  'edit.text': TextT20Regular,
  'edit.addText': TextAddT20Regular,
  'edit.image': Image20Regular,
  'edit.find': Search20Regular,
  'export.word': DocumentEdit20Regular,
  'export.powerpoint': SlideText20Regular,
  'export.excel': Table20Regular,
  'export.images': Image20Regular,
  'export.text': TextT20Regular,
  'save.reduced': DocumentCheckmark20Regular,
  'save.pdfa': Archive20Regular,
  'protect.password': LockClosed20Regular,
  'protect.sanitize': Broom20Regular,
  'redact.mark': EyeOff20Regular,
  'redact.find': Search20Regular,
  'redact.apply': Eraser20Regular,
  'sign.digital': Certificate20Regular,
  'sign.validate': ShieldCheckmark20Regular,
  'esign.fill': DocumentSignature20Regular,
  'measure.distance': Ruler20Regular,
  'measure.perimeter': Pentagon20Regular,
  'measure.area': Pentagon20Filled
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
