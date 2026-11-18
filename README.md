# Folio

A modern, Windows 11 styled PDF viewer and full-featured editor built with **Electron**, **Vite**, **React 19**, and **Fluent UI React v9**. Folio pairs the high-performance native-grade rendering of **PDFium WebAssembly** with **pdf-lib** and an Acrobat-aligned user experience tailored for the Windows 11 desktop.

Architectural plans, UI migration records, and technical spikes are documented in the [`.agents/`](.agents/) directory (including [`.agents/ELECTRON_PLAN.md`](.agents/ELECTRON_PLAN.md), [`.agents/ACROBAT_UI_MIGRATION_PLAN.md`](.agents/ACROBAT_UI_MIGRATION_PLAN.md), and [`.agents/SIGNATURE_TRUST_SPIKE.md`](.agents/SIGNATURE_TRUST_SPIKE.md)).

---

## Quick Start

### Prerequisites
- Node.js 20+
- pnpm (recommended) or Corepack

### Setup & Run

```bash
# Install dependencies
pnpm install

# Start development with hot module replacement (HMR)
# (First start compiles and caches PDFium WASM modules)
pnpm dev

# Typecheck TypeScript across both Node main and Web renderer targets
pnpm typecheck

# Run digital signature trust and certificate validation test suite
pnpm test:trust

# Build production bundles into out/
pnpm build

# Package Windows x64 NSIS installer into dist/
pnpm dist
```

> [!NOTE]
> On Windows PowerShell, if running `pnpm` encounters execution policy restrictions, invoke `pnpm.cmd` instead.

---

## Windows 11 Native Integration

- **Fluent Design & Theming**: Built with `@fluentui/react-components` v9 and Fluent System Icons. Automatically syncs with Windows Light and Dark modes and adapts to the system accent color. Windows high-contrast themes and full keyboard focus rings are supported.
- **Custom Branding & Icons**: Ships with tailored high-resolution multi-size application icons ([`assets/folio.ico`](assets/folio.ico)) and document type icons ([`assets/pdf-doc.ico`](assets/pdf-doc.ico)).
- **Windows File Associations & Default Apps**:
  - Automatically registered via NSIS installer and runtime initialization (`ensureOpenWithRegistered`) with ProgID `com.folio.app.pdf`.
  - Integrates with Windows Explorer "Open with" and Windows Settings (`Settings → Apps → Default apps`).
- **Native System Capabilities**:
  - **Read Aloud**: Uses native Windows speech synthesis to read document text from the current page.
  - **Printing**: Native Windows print dialog integration rendering vector-accurate pages.
  - **Windows OCR**: Built-in Windows Media OCR engine (`Windows.Media.Ocr` executed locally via PowerShell without cloud transmission).
  - **WIA Scanner**: Direct integration with Windows Image Acquisition for hardware scanning.
  - **System Font Discovery**: Dynamically discovers and parses TrueType font outlines installed in Windows (`C:\Windows\Fonts` and user font catalogs) for in-document text editing.

---

## Core Capabilities

### 1. Modern Shell & Navigation
- **Unified Title Bar Chrome**: Acrobat-styled top bar combining the master **Menu** flyout (all application commands), a pinned **Home** tab, document tabs (drag to reorder, star favorite, middle-click to close), and a **+ Create** button.
- **Home Hub**:
  - Collapsible Windows 11 navigation sidebar (Recent, Starred, Your computer, and categorized tool navigation).
  - Configurable Quick Actions card for instant access to common tasks.
  - View recents as a visual card grid or detailed table (filename, folder path, last opened time, file size).
  - **Privacy Lock for Protected Files**: Automatically detects password-protected PDFs, suppresses unauthenticated page thumbnail generation for privacy, and marks items with a secure lock badge.
- **All Tools Catalog**: Interactive directory of every editing, conversion, protection, and creation tool organized into Acrobat-standard categories.

### 2. Document Viewing & Viewport Tools
- **High-Performance Worker Pipeline**: PDFium compiled to WebAssembly (`@embedpdf/pdfium`) executed in a dedicated background Web Worker with zero-copy `ArrayBuffer` transfer.
- **Flexible View Modes**:
  - Single-page view and Two-page (spread) view.
  - Show cover page independently.
  - Continuous vertical scrolling toggle.
  - Rotate View (temporary viewport rotation that preserves the underlying file structure).
- **Precision Zoom & Navigation**:
  - Marquee Zoom (drag rectangular region to zoom directly into content).
  - Zoom to Page Level, Fit to Width, Fit Height, and Fit Visible Content.
  - Previous View history jump.
  - Snapshot tool: drag an area to instantly copy high-resolution imagery to the clipboard.
- **Right Rail Panels**:
  - **Comments Panel**: Grouped by page with search, type filters, and comment editing.
  - **Pages Panel**: High-resolution thumbnail strip with hover actions (rotate clockwise/counter-clockwise, delete, insert page).
  - **Bookmarks Panel**: Interactive outline tree for hierarchical navigation and direct bookmark editing.

### 3. Annotations, Markup & Drawing
- **Text Markup**: Real text-layer selection with Highlight, Underline, Strikethrough, and Squiggly underline.
- **Graphic Annotations**: Sticky notes, text boxes, freehand pen drawing (with eraser), straight lines, directional arrows, rectangles, and ellipses.
- **Stamps**: Built-in business stamps (*Approved*, *Draft*, *Confidential*, *Completed*, *For comment*, *Void*) plus support for custom stamps.
- **Quick Palette & Context Styling**: Floating movable palette with quick tool flyouts, tool pinning, color swatches, stroke thickness, and opacity selectors.

### 4. Rich Text & Content Editing
- **ProseMirror Block Editing**: In-place rich paragraph and block text editing directly on the PDF page canvas.
- **Typographic Controls**: Font family selection (using standard PDF fonts and installed Windows TrueType fonts), font size, bold, italic, underline, text color, baseline shift (superscript/subscript), indentation, and bulleted lists.
- **Image Editing**: Interactive selection layer for page graphics with 8-point resize handles, movement dragging, rotation, and deletion.
- **In-Panel Content Injectors**:
  - **Header and Footer**: Custom left, center, and right text with dynamic `{page}`, `{pages}`, and `{date}` tokens.
  - **Watermarks**: Configurable text, font size, rotation angle, opacity, color, and page scope.
  - **Bates Numbering**: Prefix, suffix, digit padding, start index, and positioning for legal and corporate compliance.
  - **Hyperlinks**: Interactive link placement supporting Web URLs (`http`/`https`), Email (`mailto`), Phone (`tel`), SMS (`sms`), and internal page jumps.
  - **File Attachments**: Embed arbitrary file attachments directly into the PDF structure.
  - **Backgrounds**: Solid color or tint overlays with customizable page ranges.

### 5. Page Organization & Assembly
- **Visual Page Grid**: Select multiple pages (Ctrl+Click, Shift+Click, Ctrl+A), drag and drop to reorder, rotate in 90° increments, or delete.
- **Insert & Replace**: Insert blank pages or extract/import specific page ranges from external PDF files.
- **Split & Extract**: Split documents into separate files by page intervals, specific ranges, or single-page outputs without overwriting originals.
- **Combine Files**: Merge multiple PDFs with custom file sequencing and selective page ranges into a single unified document.
- **Turned Page Geometry**: Robust support for pages bearing `/Rotate` dictionary tags (90°, 180°, 270°). Coordinate matrices are automatically normalized so drawing, form field placement, text editing, and redaction remain visually accurate.

### 6. Forms & Fill and Sign
- **AcroForm Filling**: Native interactive inputs for text fields (single and multiline), checkboxes, radio button groups, dropdown choice menus, and list boxes.
- **Form Authoring**: Drag-to-place form builder supporting new text inputs, checkboxes, radios, combo lists, and signature fields with configurable properties (required, read-only, styling).
- **Fill & Sign**: Quick text insertion, checkmarks, crossmarks, date stamps, and signature placement. Create reusable signatures via freehand drawing, typing, or image upload.

### 7. Digital Signatures & Trust Verification Engine
- **PKCS#7 / CMS Detached Signatures**: Industry-standard digital signing (`adbe.pkcs7.detached`, SHA-256) compatible with Adobe Acrobat and standard PDF readers.
- **Digital ID Management**: Create self-signed RSA-2048 digital ID certificates stored as password-protected `.pfx` files, or sign using existing corporate `.pfx`/`.p12` certificates.
- **Comprehensive Trust Verification** ([`src/main/trust/`](src/main/trust/)):
  - Validates cryptographic byte-range hashes and certificate signatures.
  - **Chain Building & Anchor Verification**: Validates certificate paths against the local trust store, custom imported roots, and the **Adobe Approved Trust List (AATL)** (`addressbook.acrodata`).
  - **Revocation Checking**: Downloads and parses CRLs (Certificate Revocation Lists) from issuer endpoints with local disk caching (`cacheDir`), evaluating embedded CMS and archival revocation data.
  - **Reference Time Validation**: Validates signatures against CMS `signingTime` and certificate validity windows (`notBefore` / `notAfter`).
  - **DocMDP & Certified Documents**: Identifies and respects document certification levels.

### 8. Security, Redaction & Sanitization
- **AES-256 Encryption**: Protect documents with User passwords (required to open) and Owner permissions passwords (restricting printing, copying, screen readers, editing, form filling, and markup).
- **True Redaction**:
  - Mark areas manually, by selecting text, or via automated pattern recognition (Social Security Numbers, email addresses, phone numbers, dates, and credit card numbers verified with the Luhn algorithm).
  - Permanent redaction erases underlying text glyphs, vector geometries, covered form fields/comments, and scrubs pixel regions from raster images, repacking the PDF to remove unreferenced objects.
- **Sanitize Document**: Inspect and scrub document metadata, XMP properties, embedded attachments, comments, scripts, thumbnails, and private application data.

### 9. File Conversion, Optimization & OCR
- **Reduce File Size (Compression)**:
  - 4 optimization presets: *No quality loss*, *High quality (print)*, *Balanced*, and *Smallest file (screen)*.
  - Downscales images (2800px, 1800px, 1200px max dimensions), recompresses photos as JPEG, deflates raw streams, and deduplicates unused objects.
- **Create PDF**:
  - Convert raster images (PNG, JPEG, GIF, BMP, WebP), plain text/code (`.txt`, `.md`, `.log`), and HTML web pages (rendered cleanly via headless Chromium print).
  - Convert Microsoft Office files (`.docx`, `.xlsx`, `.pptx`, etc.) via COM automation with local Microsoft Office or LibreOffice.
- **Export PDF**:
  - Export to Microsoft Word (`.docx`), Excel (`.xlsx`), PowerPoint (`.pptx`), plain text (`.txt`), and images (PNG/JPEG at 72, 150, or 300 DPI).
- **Scan & OCR**:
  - Acquire pages from connected hardware scanners via Windows WIA.
  - Apply optical character recognition (OCR) with Windows Media OCR to generate an invisible, selectable, and searchable text layer.

### 10. Measurement & PDF Standards
- **Measuring Tool**: Interactive Distance, Perimeter, and Area measurement. Supports scale calibration against known page lengths and calculates values in inches, centimeters, millimeters, points, feet, yards, meters, and miles.
- **PDF/A Conformance**: Validates and converts PDFs to PDF/A-2b standards for long-term archiving (embeds sRGB output intent, strips executable scripts/actions, ensures annotations print).
- **Compare Documents**: Word-by-word diffing between two PDF revisions with visual change summaries and added text highlights.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl + O` | Open document |
| `Ctrl + W` | Close active tab |
| `Ctrl + S` | Save document |
| `Ctrl + Shift + S` | Save a copy (Save As) |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo |
| `Ctrl + F` | Find in document |
| `F3` / `Shift + F3` (or `Ctrl + G`) | Find next / previous match |
| `Ctrl + +` / `Ctrl + -` | Zoom in / Zoom out |
| `Ctrl + 1` | Actual size (100%) |
| `Ctrl + 2` | Fit to width |
| `Ctrl + 0` | Fit to page |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | Next / previous document tab |
| `Ctrl + PageDown` / `Ctrl + PageUp` | Next / previous document tab |
| `Ctrl + P` | Print document |
| `Ctrl + D` | Document properties |
| `Ctrl + K` | Preferences (Units, theme, default views) |
| `Delete` | Delete selected annotation, image, or form field |
| `Esc` | Cancel current selection, exit active tool mode |

---

## Architecture & Codebase Layout

Folio enforces a strict separation of concerns between Node main processes and the sandboxed browser environment:

```
src/
├── main/                   # Electron Main Process
│   ├── index.ts            # Application lifecycle, IPC handlers, window management
│   ├── fileAssoc.ts        # Windows registry file association & Default Apps integration
│   ├── fonts.ts            # Windows TrueType font enumerator and parser
│   ├── recents.ts          # Recent files store, thumbnail caching, privacy locking
│   ├── signing.ts          # Digital signature generation, CMS embedding, verification
│   ├── print.ts            # Native Windows printing bridge
│   ├── ocr.ts              # Windows Media OCR PowerShell integration
│   ├── scan.ts             # Windows WIA hardware scanning bridge
│   ├── convert.ts          # Office COM & headless Chromium document converter
│   └── trust/              # Signature Trust Engine
│       ├── store.ts        # Trust store & anchor lookup (AATL, user anchors)
│       ├── validate.ts     # Certificate path evaluation & verification logic
│       ├── der.ts          # ASN.1 DER parser, CRL decoder, cryptographic verifier
│       └── acrobat.ts      # Adobe Acrobat trust store (addressbook.acrodata) parser
├── preload/                # Preload Context Bridge
│   └── index.ts            # Strongly-typed window.api (contextIsolation & sandbox enabled)
├── shared/                 # Shared Cross-Process Typings & Definitions
│   ├── ipc.ts              # IPC channel contracts, payload types, and error structures
│   ├── tools.ts            # Master tool registry and category taxonomy
│   └── pdfDate.ts          # PDF date format parsing utilities
└── renderer/src/           # React 19 + Fluent UI Renderer
    ├── main.tsx            # React application entrypoint
    ├── App.tsx             # Shell coordinator & active view container
    ├── engine/             # PDF Engine Interfaces & Workers
    │   ├── pdfiumWorker.ts # Dedicated Web Worker hosting @embedpdf/pdfium WebAssembly
    │   ├── pdfiumEngine.ts # IPdfEngine client communication bridge
    │   ├── compress.ts     # Image and stream optimization pipeline
    │   ├── pdfBuild.ts     # PDF generation and invisible text layer construction
    │   ├── pdfa.ts         # PDF/A compliance validator and builder
    │   └── export/         # Layout reconstruction and OOXML writers (docx, xlsx, pptx)
    ├── store/              # Zustand Reactive State Stores
    │   ├── workspace.ts    # Tabs, active tool, recents, viewing states
    │   ├── edits.ts        # Multi-level undo/redo operations and page mutation cache
    │   ├── markup.ts       # Annotations, form values, and drawing state
    │   ├── textedit.ts     # Rich text ProseMirror editor state
    │   ├── imageedit.ts    # Image selection, transformation, and bounds
    │   ├── content.ts      # Headers, footers, watermarks, Bates numbers, links
    │   ├── fillsign.ts     # Form authoring and signature placements
    │   └── security.ts     # Password protection, redactions, and sanitization
    ├── shell/              # Application Chrome
    │   ├── TitleBar.tsx    # Unified titlebar, tabs, and window controls
    │   ├── AppMenu.tsx     # Acrobat-aligned master Menu flyout
    │   ├── Preferences.tsx # Application preferences modal
    │   └── dialogs/        # Passwords, properties, digital ID wizard
    ├── home/               # Windows 11 Fluent Home Hub
    │   └── HomePage.tsx    # Collapsible sidebar, recents grid/list, quick actions
    ├── tools/              # Tools Directory & Tool Wizards
    │   ├── AllToolsPage.tsx# Category browsing and tool catalog
    │   └── wizards/        # Full-page creation, combine, scan, form, and compare wizards
    └── viewer/             # Core Document Viewing Canvas
        ├── DocumentView.tsx# Viewport coordinator and scroll container
        ├── CommandBar.tsx  # Quick tool tabs, document actions, find tools
        ├── QuickPalette.tsx# Floating markup and annotation tool palette
        ├── RightRail.tsx   # Panel toggles, page navigation, and view display controls
        ├── TextEditLayer.tsx   # ProseMirror rich-text block editing layer
        ├── ImageEditLayer.tsx  # Interactive image manipulation layer
        ├── AnnotationLayer.tsx # Vector annotation rendering and gestures
        ├── FormLayer.tsx       # AcroForm interactive form inputs
        └── FormAuthorLayer.tsx # Interactive form field designer
```

---

## Known Limits & Technical Notes

- **Combining Form Documents**: When combining multiple PDFs, the base document (the first document with form fields) retains full interactive field bindings. Fields from subsequent documents are rendered visually, but complex radio button groups or nested hierarchical fields from the non-base documents may become flattened due to PDFium structural limitations.
- **Hardware Scanning**: Scanning requires a physical WIA-compatible scanner connected to Windows. If no scanner is attached, the scan dialog will report that no device was detected.
- **Office Document Conversion**: Converting Word, Excel, or PowerPoint files requires Microsoft Office or LibreOffice to be installed on the local system for headless conversion.
- **Turned Pages (`/Rotate`)**: Text editing inside ProseMirror is currently restricted on rotated pages; ink markings, annotations, form fields, stamps, and redactions fully support turned pages.
- **PDF/A Best-Effort Conversion**: PDF/A conversion satisfies standard PDF/A-2b constraints without rasterizing content. For formal legal archival certification, verification with an external validator like veraPDF is recommended.
- **Undo Memory Cache**: In-memory undo history keeps snapshots of modified documents. To safeguard memory usage on large documents (e.g. >400 MB), the oldest undo steps are automatically recycled.

---

## License

This project is licensed under the MIT License. Third-party libraries and modules (`@embedpdf/pdfium`, `@embedpdf/engines`, `pdf-lib`, Fluent UI, etc.) are subject to their respective open-source licenses.
