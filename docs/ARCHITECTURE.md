# Architecture

How Folio is put together, for people who want to change it. For what the app does, see the [feature reference](FEATURES.md); for how to run the tests, see [test/README.md](../test/README.md); for shipping a version, see [RELEASING.md](RELEASING.md).

**On this page:** [Design rules](#design-rules) · [Processes](#processes) · [Life of a document](#life-of-a-document) · [The PDF engine](#the-pdf-engine) · [Undo and history](#undo-and-history) · [Commands and modes](#commands-and-modes) · [Windows integration](#windows-integration) · [Signing and trust](#signing-and-trust) · [Security model](#security-model) · [Tech stack](#tech-stack) · [Source layout](#source-layout) · [Gotchas](#gotchas)

## Design rules

1. **All PDF access sits behind `IPdfEngine`.** The UI never touches PDF bytes or PDFium directly, so the engine can change without touching a component.
2. **Features are data before they are UI.** Every action is a command in one registry; the seven modes, the menus, the palette and the shortcut list are views of that registry. A test fails if a command is not placed anywhere.
3. **The renderer is untrusted.** It runs sandboxed with context isolation and can only reach the file system, Windows and the network through a small, typed bridge in the main process.
4. **Work stays local.** Nothing in the app uploads a document. The only network traffic is the update check and the certificate lookups a signature check needs.

## Processes

```mermaid
flowchart LR
  subgraph R["Renderer (sandboxed)"]
    UI["React, Fluent UI, zustand<br/>workbench, panels, palette"]
  end
  subgraph W["Web Worker"]
    PDF["PDFium (WebAssembly)<br/>EmbedPDF, pdf-lib"]
  end
  subgraph M["Main process"]
    IO["files, recents, settings<br/>signing and trust, updater"]
  end
  subgraph WIN["Windows"]
    PS["PowerShell bridges<br/>OCR, WIA scan, Office COM"]
    CR["Hidden Chromium window<br/>HTML and text to PDF"]
  end
  UI <-->|"typed window.api (preload)"| IO
  UI <-->|"IPdfEngine messages"| PDF
  IO --> PS
  IO --> CR
  IO -->|"electron-updater"| GH[("GitHub Releases")]
```

| Process | Owns | Does not |
|---|---|---|
| **Renderer** (`src/renderer`) | Everything on screen: tabs, the document view, panels, dialogs, state, the command registry | Read or write files, run programs, or open sockets |
| **PDF worker** (`engine/pdfium.worker.ts`) | PDFium in WebAssembly, `pdf-lib`, every operation on a document's bytes | Know anything about the UI |
| **Main** (`src/main`) | Windows and dialogs, file reads and writes, recents and settings, digital signing and trust checks, the OCR, scan and Office bridges, the updater | Hold document state; it only sees bytes in transit |
| **Preload** (`src/preload`) | The typed `window.api` bridge, built from the `IPC` channel names and the `FolioApi` type in `src/shared/ipc.ts` | Expose Node or Electron objects |

## Life of a document

```mermaid
sequenceDiagram
  participant U as User
  participant R as Renderer
  participant M as Main
  participant W as PDF worker
  U->>R: Open file (dialog, drop, argv, recent)
  R->>M: file:read (path)
  M-->>R: bytes (path now counts as known)
  R->>W: open(bytes, password)
  W-->>R: docId, page sizes, protection
  loop visible pages, then thumbnails
    R->>W: renderPage(docId, page, width, priority)
    W-->>R: bitmap
  end
  U->>R: Annotate, edit, fill, organize...
  R->>W: annotation, field or page operation
  W-->>R: updated page, and the change goes on the undo stack
  U->>R: Ctrl+S
  R->>W: save(docId)
  W-->>R: bytes
  R->>M: file:save (path, bytes)
  M-->>R: saved path (a dialog asks first if the path is not a known one)
```

- **Opening.** `readFile` in the main process records the path as known. A file that needs a password is opened with it, and the owner password is remembered for the tab so the owner keeps full access.
- **Rendering.** Pages are rendered by the worker at the width asked for. Lower `priority` numbers run first: 0 is a visible page, 1 a thumbnail. Pages are decoded again only when a change touches them.
- **Whole-document changes** (organize, combine, protect, redact, compress and similar) produce a new file. `runChange` in `store/pages.ts` swaps the tab's bytes while keeping its zoom and position, and records the old file so Undo can bring it back.
- **Saving.** Save rewrites the whole file rather than appending an update. Folio only overwrites a file the user opened or saved in this session; for any other path it asks where to save. A file made by extracting or combining has no path yet, so Save asks where to put it.

## The PDF engine

`IPdfEngine` (`engine/types.ts`) is the whole surface the UI sees: open, render, page text and text blocks, search, annotations and form fields, page operations, protection, redaction, hidden-data removal, signature appearance, save. `PdfiumEngine` (`engine/pdfiumEngine.ts`) is the only implementation; it posts typed messages (`engine/protocol.ts`) to a module worker.

Three libraries share the work inside the worker:

| Library | Used for |
|---|---|
| **EmbedPDF `PdfiumNative`** | Opening, annotations, form fields, saving, encryption, redaction |
| **Raw PDFium calls** | Text lines and search, rotated-page rendering, page operations, shape removal, the text and object editors |
| **`pdf-lib`** | The file-structure work PDFium cannot do: XMP metadata, attachments, scripts, outlines, form-field creation, pruning unreferenced objects, compression |

Things that are easy to get wrong here:

- `PdfiumNative` caches loaded pages for about five seconds. A raw edit to a page must use the same page pointer, or the next native call brings the old content back.
- Page operations use raw documents and keep every source open until saved; imported form fields from a closed source crash otherwise.
- PDFium's save keeps unreachable objects (a removed attachment's bytes stay in the file), so redaction and clean-up run a `pdf-lib` reachability prune afterwards (`engine/hiddenData.ts`).
- Pages with a `/Rotate` entry need coordinates converted in the worker (`readOnPage` and `displayedRect`); annotations, widgets and stamps each have a turned-page path.

The export writers (`engine/export/layout.ts`, `writers.ts`) rebuild paragraphs, tables and columns from where text sits and write `.docx`, `.xlsx`, `.pptx` and `.txt` with `fflate`. They run in the worker.

## Undo and history

There are two kinds of undo step, both on one stack per tab (`store/edits.ts`):

- **Markup steps** (add, change or delete an annotation; set a form field) record just what changed and the pages it touched, so Undo re-reads those pages.
- **Structure steps** (anything that rewrites the file) keep a copy of the file as it was.

The stack holds at most 200 steps, and structure steps are dropped oldest-first past about 400 MB of snapshots. Related changes (a measurement and its label, every match of Find and redact) are one step.

## Commands and modes

- `commands/registry.ts` defines every command once: id, label, shortcut, `enabled(context)` and `run(context)`. Menus, the palette, the toolbar and the key handler all read it.
- `commands/modes.ts` places commands, page tools and option forms into the seven workbench modes (Read, Annotate, Edit, Forms and signing, Pages, Protect, Convert). It defines no behaviour, only placement.
- `shared/tools.ts` is the tool registry behind Home and the All tools page; `TOOL_VIA` maps a tool launcher to the toolbar button that already does its job.
- `commands/shortcutOverrides.ts` applies the user's rebinding on top of the defaults, and refuses conflicts and reserved keys.
- The **parity test** (`test/e2e/scenarios/00-parity.mjs`) fails when a command, a tool or an option form is not reachable from a mode, the app menu or the reviewed palette-only list. When you add a command, add it to `modes.ts` in the same change.

State lives in zustand stores under `renderer/src/store/`. The main ones are `workspace` (tabs and per-tab view state), `markup` (annotations, fields, change flag), `edits` (history and save), `pages`, `security`, `redaction`, `activity` (long jobs) and `updates`. With `FOLIO_TEST=1` the stores and engine are exposed as `window.__studio` for the end-to-end tests; the variable has no effect in an installed app.

## Windows integration

Electron cannot call WinRT, COM or WIA directly, so `src/main` uses short scripts that are part of the app (never read from elsewhere) and run with the machine's own execution policy:

| Feature | Mechanism | File |
|---|---|---|
| Text recognition | `Windows.Media.Ocr` through a PowerShell script; pages go in as PNG files in a private temporary folder that is deleted afterwards | `ocr.ts` |
| Scanning | The Windows Image Acquisition common dialog, from a PowerShell script | `scan.ts` |
| Word, Excel, PowerPoint to PDF | COM from a PowerShell script, files opened read-only with macros off; LibreOffice is the fallback | `convert.ts` |
| Text and HTML to PDF | A hidden Chromium window with scripts and network switched off, then `printToPDF` | `convert.ts` |
| Printing | Pages drawn to a hidden window, then the Windows print dialog | `print.ts` |
| Installed fonts for the text editor | Reads the name table and flags of installed TrueType faces | `fonts.ts` |
| Default PDF app | NSIS macros register Folio under *Default apps* | `build/installer.nsh`, `fileAssoc.ts` |

## Signing and trust

- `main/signing.ts` makes `adbe.pkcs7.detached` CMS signatures. It adds an empty signature field, reserves 16 KB, fixes the byte ranges and patches the signature in; the file must be written to disk exactly as returned, because the signature covers every byte but its own space.
- `main/trust/` decides whether a signer is vouched for. `validate.ts` builds a path from the signer to an anchor in the trust store, checks every certificate as of the signing time, then asks the issuers' CRLs about revocation (embedded, cached or downloaded). `store.ts` keeps the user's anchors in one JSON file and can import certificates from PEM, DER, PKCS#7 or an existing Acrobat trust list; `acrobat.ts` reads that list; `der.ts` is the small ASN.1 reader that covers what Node's `X509Certificate` does not show.
- Signature validity is also painted onto a signed field's appearance (`viewer/SignatureOverlay.tsx`, layout read by `engine/signatureLook.ts`), so the box shows a status that matches the check.

## Security model

- **Window.** `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`. Navigation away from the app is blocked, and new windows are denied. A link in a document may hand a web page, mail, phone or text-message address to the system, and nothing else (no files, no scripts).
- **Origin and CSP.** The renderer loads from a custom `app://` scheme so workers and the WebAssembly fetch work. Its Content Security Policy is `default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'none'`.
- **File access.** The main process keeps two allow-lists: paths the user opened or saved (the only ones saving overwrites) and files the user chose to convert (the only ones the converters read).
- **Converters.** Office files open read-only with macros disabled and links not updated; HTML prints with scripts and network off.
- **Network.** Only the updater (main process) and signature validation reach the network.
- **Author name.** New comments are stamped with the Windows account name (passed to the renderer at start-up), so that name travels inside annotated files.

## Tech stack

| Layer | Choice |
|---|---|
| Shell | Electron 45, `electron-vite` 6, `electron-builder` (NSIS installer), `electron-updater` |
| UI | React 19, TypeScript 5.9, Vite 8, Fluent UI React v9, zustand |
| PDF engine | PDFium compiled to WebAssembly through `@embedpdf/*`, plus `pdf-lib` |
| Rich text editing | ProseMirror |
| Signing and trust | `node-forge`, Node `crypto` X.509, own CMS and CRL handling |
| Export writers | `fflate` for the `.docx`, `.xlsx` and `.pptx` containers |
| Compare | `diff` (word level) |
| Tooling | pnpm 11 (through Corepack), Node 24 |

## Source layout

```
src/
  main/            Electron main process
    index.ts         window, IPC handlers, app:// protocol, CSP, allow-lists
    signing.ts       digital IDs and CMS signing
    trust/           trust store, Acrobat list import, path and CRL validation, DER reader
    ocr.ts scan.ts convert.ts print.ts fonts.ts    Windows bridges
    recents.ts settings.ts fileAssoc.ts            data kept on disk, file association
    updater.ts updateMessages.ts                   electron-updater and its user-facing messages
  preload/         The typed window.api bridge
  shared/          Code both sides read: ipc.ts (channels and types), tools.ts, releaseNotes.ts, pdfDate.ts
  renderer/src/
    engine/          IPdfEngine, the worker and its client; export/, compress, pdfa, pdfBuild, hiddenData
    store/           zustand stores and the actions that use them
    commands/        registry, modes, menus, icons, shortcut overrides
    shell/           Title bar, tab strip, dialogs, error sheet, notices, update prompt
    viewer/          Page canvas, text and annotation layers, edit layers, Navigator, Inspector, panels/
    tools/           All tools page, task pages (wizards/: Create, Combine, Scan and OCR, Prepare a form, Compare)
    palette/         Command palette and shortcuts overlay
    settings/        The Settings tab and shortcut editor
    home/            The Home page
    theme/           Tokens, brand accent, surfaces, Windows appearance
    ui/              The shared component kit (see ui/README.md)
test/              unit, integration and e2e suites (see test/README.md)
tools/             Scripts for investigating by hand; not tests
build/             NSIS macros for the installer
assets/            Icons, and the README banners
docs/              This documentation
```

## Gotchas

Lessons that cost time once; keep them in mind when changing the UI.

- **Never put layout styles (height, display, position) on `FluentProvider`'s class.** Fluent copies it onto the portal wrapper used by tooltips, menus and dropdowns, which then covers the window. Layout belongs on an inner `div` in `App.tsx`.
- **A layer with `pointer-events: none` passes that down to its children.** Floating bars and editors rendered inside the annotation layer need `pointerEvents: 'auto'`.
- **Griffel (`makeStyles`) rejects `borderColor`.** Use `border` or `outline`.
- **Lazy views must be waited for.** Heavy views and dialogs load through `shell/lazy.tsx`, so tests wait for the view (for example `[data-frame="task-page"]`) before looking inside it.
- **Every tab stays mounted.** Scope DOM lookups for per-tab UI to the visible frame layer.
- **Source files use CRLF line endings.** Keep them when patching with scripts.
