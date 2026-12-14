import {
  ArrowExport20Regular,
  DocumentPdf20Regular,
  Chat20Regular,
  FolderZip20Regular,
  DocumentAdd20Regular,
  Grid20Regular,
  DocumentCheckmark20Regular,
  DocumentMultiple20Regular,
  DocumentSignature20Regular,
  DocumentTableSearch20Regular,
  EyeOff20Regular,
  Broom20Regular,
  LockClosed20Regular,
  Ruler20Regular,
  ScanText20Regular,
  Tag20Regular,
  TextEditStyle20Regular,
  Textbox20Regular,
  ContentView20Regular,
  Certificate20Regular
} from '@fluentui/react-icons'

const ICONS: Record<string, React.ComponentType> = {
  'create-pdf': DocumentAdd20Regular,
  combine: DocumentMultiple20Regular,
  organize: Grid20Regular,
  edit: TextEditStyle20Regular,
  stamp: Tag20Regular,
  measure: Ruler20Regular,
  comment: Chat20Regular,
  compare: DocumentTableSearch20Regular,
  'fill-sign': DocumentSignature20Regular,
  'prepare-form': Textbox20Regular,
  certificates: Certificate20Regular,
  protect: LockClosed20Regular,
  redact: EyeOff20Regular,
  sanitize: Broom20Regular,
  export: ArrowExport20Regular,
  'scan-ocr': ScanText20Regular,
  compress: FolderZip20Regular,
  standards: DocumentCheckmark20Regular,
  'convert-to-pdf': DocumentPdf20Regular
}

export const hasToolIcon = (id: string): boolean => id in ICONS

export function ToolIcon({ id }: { id: string }): React.JSX.Element {
  const Icon = ICONS[id] ?? ContentView20Regular
  return <Icon />
}
