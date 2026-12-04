/**
 * The tool registry: the one list that the All tools page, Home, the left tool panels, the tool search and
 * the tab titles read from, in the same grouping Acrobat uses. Only tools that exist are listed; a tool for
 * a feature the app does not have is simply not here.
 */
export type ToolCategory = 'edit' | 'convert' | 'create' | 'esign' | 'protect' | 'review' | 'prepare'

/** How a tool starts when no file is open: a full-width wizard page, or a panel next to an empty canvas. */
export type ToolLanding = 'wizard' | 'panel'

/** The option forms a panel can hold in place (instead of a dialog). */
export type PanelFormId = 'header-footer' | 'watermark' | 'bates' | 'link' | 'button' | 'attach' | 'background' | 'compress' | 'stamp' | 'protect' | 'sanitize' | 'redact-find' | 'redact-apply'

/** One row of a tool's panel: a command from the command registry, or a form that opens in the panel. */
export interface PanelItem {
  command?: string
  form?: PanelFormId
  /** Shown instead of the command's own label (required for a form). */
  label?: string
  /** A form that starts open. */
  open?: boolean
}

export interface PanelSection {
  /** Small capitals heading, such as "ADD CONTENT". Omitted for a section without one. */
  title?: string
  items: PanelItem[]
}

export interface ToolDefinition {
  id: string
  title: string
  description: string
  category: ToolCategory
  /** The tool works on an open document; with none open it first asks for a file. */
  requiresDoc: boolean
  /** The colour of the tool's icon on the All tools page. */
  accent: string
  landing: ToolLanding
  /** What the tool's button says on the All tools page: "Open" for a tool with its own view, "Select a file" for one that goes straight to choosing a file. */
  button: 'Open' | 'Select a file'
  /** Kept out of the grids and search (it is reached from another tool's panel). */
  hidden?: boolean
  /** The tool's left panel. */
  panel?: PanelSection[]
  /** The line shown in the middle of the tool's page while no file is open. */
  headline?: string
}

export const TOOL_CATEGORIES: { id: ToolCategory; title: string }[] = [
  { id: 'edit', title: 'Edit' },
  { id: 'convert', title: 'Convert' },
  { id: 'create', title: 'Create' },
  { id: 'esign', title: 'E-Sign' },
  { id: 'protect', title: 'Protect' },
  { id: 'review', title: 'Share and review' },
  { id: 'prepare', title: 'Prepare' }
]

const PINK = '#E3008C'
const GREEN = '#2E9E3F'
const PURPLE = '#8764B8'
const TEAL = '#0E8A8A'
const RED = '#E5484D'
const BLUE = '#0F6CBD'
const YELLOW = '#E8A800'
const INDIGO = '#6B69D6'

export const TOOLS: ToolDefinition[] = [
  {
    id: 'edit',
    title: 'Edit a PDF',
    description: 'Retype lines of text in a PDF',
    category: 'edit',
    requiresDoc: true,
    accent: PINK,
    landing: 'panel',
    button: 'Open',
    headline: 'Edit text and add headers, footers, watermarks and page numbers.',
    panel: [
      {
        title: 'MODIFY PAGE',
        items: [{ command: 'pages.rotateCw' }, { command: 'pages.insertFromFile' }, { command: 'pages.delete' }, { command: 'pages.extract' }, { command: 'tool.organize', label: 'Organize pages' }]
      },
      {
        title: 'ADD CONTENT',
        items: [{ command: 'edit.addText', label: 'Text' }, { command: 'edit.image', label: 'Image' }, { form: 'header-footer', label: 'Header and footer' }, { form: 'watermark', label: 'Watermark' }, { form: 'link', label: 'Link' }, { form: 'bates', label: 'Bates numbering' }, { form: 'button', label: 'Button' }, { form: 'attach', label: 'Attach file' }, { form: 'background', label: 'Background' }]
      },
      { title: 'OTHER OPTIONS', items: [{ command: 'tool.combine' }, { command: 'tool.redact' }, { command: 'tool.prepare-form' }] }
    ]
  },
  {
    id: 'organize',
    title: 'Organize pages',
    description: 'Delete, insert, extract, rotate or reorder pages',
    category: 'edit',
    requiresDoc: true,
    accent: GREEN,
    landing: 'panel',
    button: 'Open',
    headline: 'Rotate, insert, extract, split or delete pages.',
    // The page selection, the icon row, Insert and Replace come first (viewer/panels/OrganizePanel.tsx); these follow them.
    panel: [{ items: [{ command: 'pages.split', label: 'Split' }, { form: 'bates', label: 'Bates numbering' }] }]
  },
  {
    id: 'prepare-form',
    title: 'Prepare a form',
    description: 'Turn a document into a fillable form',
    category: 'edit',
    requiresDoc: true,
    accent: PURPLE,
    landing: 'wizard',
    button: 'Open',
    // With a document open the tool is a mode whose options (field types, radio group) the panel shows; see ModeOptions.
    panel: []
  },

  {
    id: 'export',
    title: 'Export a PDF',
    description: 'Convert a PDF to Word, Excel, PowerPoint, text and images',
    category: 'convert',
    requiresDoc: true,
    accent: TEAL,
    landing: 'panel',
    button: 'Open',
    headline: 'Turn a PDF into a Word, Excel or PowerPoint file, text or pictures.',
    panel: [
      {
        title: 'EXPORT PDF TO',
        items: [{ command: 'export.word' }, { command: 'export.powerpoint' }, { command: 'export.excel' }, { command: 'export.images' }, { command: 'export.text' }]
      },
      { title: 'OTHER OPTIONS', items: [{ command: 'tool.convert-to-pdf' }, { command: 'tool.compress' }, { command: 'tool.scan-ocr' }] }
    ]
  },
  {
    id: 'convert-to-pdf',
    title: 'Convert to PDF',
    description: 'Make a PDF from a picture, text, web page or Office file',
    category: 'convert',
    requiresDoc: false,
    accent: RED,
    landing: 'wizard',
    button: 'Select a file'
  },
  {
    id: 'compress',
    title: 'Compress a PDF',
    description: 'Reduce the size of your PDF file',
    category: 'convert',
    requiresDoc: true,
    accent: RED,
    landing: 'panel',
    button: 'Open',
    headline: 'Reduce your PDF file size and control image settings.',
    panel: [{ title: 'REDUCE FILE SIZE', items: [{ form: 'compress', label: 'Single file', open: true }] }]
  },
  {
    id: 'scan-ocr',
    title: 'Scan & OCR',
    description: 'Turn scans into searchable PDFs',
    category: 'convert',
    requiresDoc: false,
    accent: GREEN,
    landing: 'wizard',
    button: 'Open'
  },

  {
    id: 'create-pdf',
    title: 'Create a PDF',
    description: 'Create a PDF from images or Office files',
    category: 'create',
    requiresDoc: false,
    accent: RED,
    landing: 'wizard',
    button: 'Open'
  },
  {
    id: 'combine',
    title: 'Combine files',
    description: 'Combine multiple files into a single PDF',
    category: 'create',
    requiresDoc: false,
    accent: INDIGO,
    landing: 'wizard',
    button: 'Open'
  },

  {
    id: 'fill-sign',
    title: 'Fill & Sign',
    description: 'Fill in forms and sign documents',
    category: 'esign',
    requiresDoc: true,
    accent: PURPLE,
    landing: 'panel',
    button: 'Open',
    headline: 'Fill in forms and sign them.',
    panel: [{ title: 'FILL AND SIGN YOURSELF', items: [{ command: 'esign.fill' }] }]
  },

  {
    id: 'protect',
    title: 'Protect a PDF',
    description: 'Set passwords and restrict copying, printing and editing',
    category: 'protect',
    requiresDoc: true,
    accent: BLUE,
    landing: 'panel',
    button: 'Open',
    headline: 'Secure a PDF with a password and set permissions.',
    panel: [{ items: [{ form: 'protect', label: 'Protect with password', open: true }, { form: 'sanitize', label: 'Remove hidden information' }] }]
  },
  {
    id: 'redact',
    title: 'Redact a PDF',
    description: 'Permanently remove sensitive content',
    category: 'protect',
    requiresDoc: true,
    accent: PINK,
    landing: 'panel',
    button: 'Open',
    headline: 'Permanently delete sensitive content and hidden data.',
    panel: [
      { items: [{ command: 'redact.mark', label: 'Redact text and images' }, { form: 'redact-find', label: 'Find text and redact' }, { form: 'redact-apply', label: 'Apply redactions' }] },
      { items: [{ form: 'sanitize', label: 'Sanitize document' }] }
    ]
  },
  {
    id: 'certificates',
    title: 'Use a certificate',
    description: 'Sign documents with a digital ID and check signatures',
    category: 'protect',
    requiresDoc: true,
    accent: TEAL,
    landing: 'panel',
    button: 'Open',
    headline: 'Sign with a digital ID and check the signatures in a file.',
    panel: [{ items: [{ command: 'sign.digital' }, { command: 'sign.validate' }] }]
  },
  {
    id: 'sanitize',
    title: 'Remove hidden information',
    description: 'Clear metadata, attachments, comments and scripts',
    category: 'protect',
    requiresDoc: true,
    accent: BLUE,
    landing: 'panel',
    button: 'Open',
    hidden: true
  },

  {
    id: 'comment',
    title: 'Add comments',
    description: 'Add highlights, sticky notes and markup',
    category: 'review',
    requiresDoc: true,
    accent: YELLOW,
    landing: 'panel',
    button: 'Select a file'
  },
  {
    id: 'stamp',
    title: 'Add a stamp',
    description: "Add stamps such as 'Approved' or 'Draft'",
    category: 'review',
    requiresDoc: true,
    accent: PURPLE,
    landing: 'panel',
    button: 'Open',
    headline: 'Add stamps such as Approved or Draft.',
    panel: [{ items: [{ form: 'stamp', label: 'Stamps palette', open: true }, { form: 'bates', label: 'Bates numbering' }] }]
  },
  {
    id: 'compare',
    title: 'Compare files',
    description: 'Show how the text changed between two versions',
    category: 'review',
    requiresDoc: true,
    accent: PINK,
    landing: 'wizard',
    button: 'Open'
  },

  {
    id: 'standards',
    title: 'Apply PDF standards',
    description: 'Create PDF/A files',
    category: 'prepare',
    requiresDoc: true,
    accent: RED,
    landing: 'panel',
    button: 'Open',
    headline: 'Check a PDF against PDF/A and convert it for long-term storage.',
    panel: [{ title: 'ARCHIVING', items: [{ command: 'save.pdfa', label: 'Check and convert to PDF/A…' }] }]
  },
  {
    id: 'measure',
    title: 'Measure objects',
    description: 'Measure distance, area and perimeter',
    category: 'prepare',
    requiresDoc: true,
    accent: PURPLE,
    landing: 'panel',
    button: 'Open',
    headline: 'Measure distances, perimeters and areas on a page.',
    panel: [{ items: [{ command: 'measure.distance' }, { command: 'measure.perimeter' }, { command: 'measure.area' }] }]
  }
]

export const toolById = (id: string): ToolDefinition | undefined => TOOLS.find((tool) => tool.id === id)

/** The tools shown in grids and search, in registry order. */
export const visibleTools = (): ToolDefinition[] => TOOLS.filter((tool) => !tool.hidden)
