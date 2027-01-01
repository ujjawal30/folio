<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/hero-dark.png">
    <img src="assets/hero-light.png" alt="Folio — free, open-source PDF viewer and editor for Windows 11 with Fluent UI" width="100%">
  </picture>
</h1>

<p align="center">
  <strong>Free, Open-Source PDF Viewer, Editor, Annotator &amp; Signer for Windows 11</strong>
</p>

<p align="center">
  <a href="https://github.com/ujjawal30/folio/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/ujjawal30/folio?style=flat-square&color=0078D4&label=release"></a>
  <a href="https://github.com/ujjawal30/folio/releases"><img alt="Total downloads" src="https://img.shields.io/github/downloads/ujjawal30/folio/total?style=flat-square&color=0078D4&label=downloads"></a>
  <a href="https://github.com/ujjawal30/folio/actions/workflows/draft-release.yml"><img alt="Build status" src="https://img.shields.io/github/actions/workflow/status/ujjawal30/folio/draft-release.yml?style=flat-square&label=build"></a>
  <a href="https://github.com/ujjawal30/folio/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/ujjawal30/folio?style=flat-square&color=0078D4"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-brightgreen?style=flat-square"></a>
  <img alt="Windows 11 and Windows 10 x64" src="https://img.shields.io/badge/Windows%2011%20%2F%2010-x64-0078D4?style=flat-square&logo=windows11&logoColor=white">
</p>

<h3 align="center">
  <a href="#install">Install</a>
  <span> · </span>
  <a href="#features">Features</a>
  <span> · </span>
  <a href="#why-folio">Why Folio</a>
  <span> · </span>
  <a href="#keyboard-shortcuts">Shortcuts</a>
  <span> · </span>
  <a href="#privacy">Privacy</a>
  <span> · </span>
  <a href="#faq">FAQ</a>
  <span> · </span>
  <a href="docs/FEATURES.md">Feature reference</a>
  <span> · </span>
  <a href="#build-from-source">Build</a>
</h3>

<p align="center">
  <a href="https://github.com/ujjawal30/folio/releases/latest"><img alt="Download Folio free PDF editor for Windows" src="https://img.shields.io/badge/Download%20Folio-0078D4?style=for-the-badge&logo=windows11&logoColor=white" height="40"></a>
</p>

**Folio** is a free, open-source **PDF viewer and editor for Windows 11 and Windows 10** that handles reading, annotating, editing text and images, filling and signing forms, digital signatures, permanent redaction, page organization, OCR, and file conversion in one desktop app. Built as a lightweight, offline **Adobe Acrobat alternative for Windows**, it requires no subscription, account, or cloud upload. It uses **Fluent UI** with light/dark mode, **Folio Azure** or your Windows accent color, and keeps every document strictly on your PC.

## Features

The document window organizes every tool into seven focused modes, each one shortcut apart (<kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>Alt</kbd>+<kbd>7</kbd>). The toolbar shows only what fits the task in front of you, while the right-hand Inspector displays live properties and settings for your selection or active tool.

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/home-dark.png">
        <img src="docs/screenshots/home-light.png" alt="Folio Home screen for Windows 11 with recent PDF thumbnails, search, quick tasks, and Folio Azure branding">
      </picture>
      <h4>Home &amp; tabs</h4>
      Jump back into recent PDFs with thumbnail previews, star favorites, launch quick tasks, or search across files and tools. Password-protected PDFs show a lock icon instead of a preview.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/read-dark.png">
        <img src="docs/screenshots/read-light.png" alt="Folio Read mode displaying a multi-page business report PDF with page thumbnails and zoom controls">
      </picture>
      <h4>Read</h4>
      Fast PDFium WebAssembly rendering with single-page and two-page spreads, cover page, fit width/height/visible, rotate view, marquee zoom, snapshot to clipboard, search, bookmarks, and read aloud.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/annotate-dark.png">
        <img src="docs/screenshots/annotate-light.png" alt="Folio Annotate mode with yellow highlights, sticky note, ellipse markup, text box callout, and searchable comments panel">
      </picture>
      <h4>Annotate</h4>
      Highlight, underline, strike through, draw freehand, add sticky notes, text boxes, shapes, stamps, and calibrated measurements. Search, filter, and manage every comment from one panel.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/edit-dark.png">
        <img src="docs/screenshots/edit-light.png" alt="Folio Edit mode with a PDF paragraph selected and Inspector controls for font, size, alignment, line spacing, and color">
      </picture>
      <h4>Edit PDF text &amp; images</h4>
      Edit PDF text in place with installed TrueType or standard fonts, size, color, lists, alignment, and spacing controls. Move, resize, and rotate images and shapes, or add headers, footers, watermarks, links, buttons, and Bates numbers.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/forms-dark.png">
        <img src="docs/screenshots/forms-light.png" alt="Folio Forms and Sign mode with a fillable PDF Service Agreement and highlighted AcroForm fields">
      </picture>
      <h4>Forms &amp; digital signatures</h4>
      Fill AcroForm fields, place signatures and initials, build custom fillable PDF forms, and sign with PKCS#7/CMS digital IDs (<code>.pfx</code>/<code>.p12</code>). Embedded signatures are validated automatically against trust stores and CRLs.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/redact-dark.png">
        <img src="docs/screenshots/redact-light.png" alt="Folio Protect mode finding email domains in a PDF and marking three permanent redaction areas with an Apply redactions banner">
      </picture>
      <h4>Protect &amp; redact</h4>
      Find a phrase or personal data (emails, SSNs, phone numbers, credit cards, dates), mark matches, and apply true redaction. Text, image pixels, and unreferenced objects under marks are stripped from the saved copy.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/pages-dark.png">
        <img src="docs/screenshots/pages-light.png" alt="Folio Pages mode showing a visual thumbnail grid for reordering, rotating, deleting, splitting, and combining PDF pages">
      </picture>
      <h4>Pages (merge, split &amp; organize)</h4>
      View every page in a thumbnail grid. Drag to reorder, rotate, delete, insert, replace, extract, split by range or interval, edit bookmarks, and combine multiple PDFs into one file.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/palette-dark.png">
        <img src="docs/screenshots/palette-light.png" alt="Folio command palette opened with Ctrl+K showing PDF commands and tools matching sign">
      </picture>
      <h4>Command palette</h4>
      Press <kbd>Ctrl</kbd>+<kbd>K</kbd> to jump to any command, PDF tool, recent file, page (<code>#</code>), bookmark (<code>@</code>), or in-document search (<code>/</code>). Start typing and hit Enter.
    </td>
  </tr>
</table>

### All seven workbench modes

| Mode | Shortcut | What you can do |
|---|---|---|
| **Read** | <kbd>Alt</kbd>+<kbd>1</kbd> | Single/two-page view, cover page, fit width/height/content, marquee zoom, snapshot, read aloud, find, full screen |
| **Annotate** | <kbd>Alt</kbd>+<kbd>2</kbd> | Highlights, underline, strikethrough, wavy underline, notes, text boxes, shapes, pen, stamps, measure distance/perimeter/area, compare two PDFs |
| **Edit** | <kbd>Alt</kbd>+<kbd>3</kbd> | Edit PDF text in place, add text and images, resize/rotate objects, headers &amp; footers, watermarks, backgrounds, Bates numbering, links, buttons, attachments |
| **Forms &amp; Sign** | <kbd>Alt</kbd>+<kbd>4</kbd> | Fill AcroForm PDFs, Fill &amp; Sign marks, draw/type/image signatures &amp; initials, prepare fillable forms, PKCS#7 digital signing &amp; certificate validation |
| **Pages** | <kbd>Alt</kbd>+<kbd>5</kbd> | Organize thumbnail grid, rotate, reorder, delete, insert blank/PDF pages, replace, extract, split, combine/merge PDFs, edit bookmarks |
| **Protect** | <kbd>Alt</kbd>+<kbd>6</kbd> | AES-256 open/owner password &amp; permissions, permanent text/image redaction, remove hidden metadata, check &amp; convert to PDF/A-2b |
| **Convert** | <kbd>Alt</kbd>+<kbd>7</kbd> | Create PDF from images, text, HTML, or Office files; export PDF to Word (`.docx`), Excel (`.xlsx`), PowerPoint (`.pptx`), PNG/JPEG, or text; Scan &amp; OCR (Windows OCR); compress/reduce PDF file size |

See the complete [feature reference](docs/FEATURES.md) for detailed behavior and tool options.

## Why Folio

| Capability | Folio | Typical free viewers | Paid subscription PDF suites |
|---|---|---|---|
| **Price &amp; license** | Free, open source (MIT) | Free (often limited or ad-supported) | Monthly / annual subscription |
| **Account &amp; cloud** | No account, no telemetry | Often prompts sign-in or upsells | Account usually required |
| **Privacy** | 100% local processing on your PC | Local viewing; editing often cloud-based | Mix of local and cloud services |
| **Edit text &amp; images** | Built-in rich block &amp; object editor | Usually locked behind paid tier | Included |
| **Fill, Sign &amp; Digital IDs** | AcroForm authoring + PKCS#7/AATL validation | Basic filling / image signatures | Included |
| **True PDF redaction** | Strips text, pixels &amp; hidden objects | Usually unavailable | Included |
| **Merge, Split &amp; Organize** | Full grid, extract, split, combine | Usually limited or paid | Included |
| **Convert, Compress &amp; OCR** | Local Office/HTML/image conversion, Windows OCR, 4 compression presets | Usually paid or web-upload | Included |

## Install

1. Open the [latest release](https://github.com/ujjawal30/folio/releases/latest).
2. Download **Folio-&lt;version&gt;-setup.exe** and run it.
3. Choose an install folder. The default installation is per-user, so administrator rights are not required.

The installer registers Folio as a `.pdf` handler (`com.folio.app.pdf`) with custom app and PDF document icons. To make Folio your default PDF viewer on Windows, open **Settings → Apps → Default apps** and select **Folio**.

> [!NOTE]
> The installer is not code-signed yet, so Windows SmartScreen may show a warning the first time you run it (click *More info*, then *Run anyway*). Automatic updates are verified against the SHA-512 checksum in each release's `latest.yml`.

Folio checks GitHub Releases for updates in the background, downloads new releases quietly, and surfaces an **Update** button in the title bar so you decide when to restart. You can toggle automatic checks in **Settings → About**.

**Optional integrations**

- **Microsoft Word, Excel, or PowerPoint** (or LibreOffice as a fallback) for converting Office documents to PDF
- **Windows OCR language pack** for offline text recognition (English is preinstalled on most Windows PCs)
- **WIA-compatible scanner** for scanning directly into a new PDF

## Keyboard shortcuts

Press <kbd>?</kbd> or <kbd>Ctrl</kbd>+<kbd>/</kbd> inside Folio for the live searchable shortcut list. Non-fixed shortcuts can be rebound in **Settings → Shortcuts** (<kbd>Ctrl</kbd>+<kbd>,</kbd>).

### File and tabs

| Keys | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>O</kbd> | Open a PDF |
| <kbd>Ctrl</kbd>+<kbd>S</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> | Save / Save as |
| <kbd>Ctrl</kbd>+<kbd>P</kbd> | Print |
| <kbd>Ctrl</kbd>+<kbd>D</kbd> | Document properties |
| <kbd>Ctrl</kbd>+<kbd>T</kbd> / <kbd>Ctrl</kbd>+<kbd>W</kbd> | New tab / Close tab |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd> | Reopen closed tab |
| <kbd>Ctrl</kbd>+<kbd>Tab</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Tab</kbd> | Next / previous tab |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>9</kbd> | Jump to tab 1 to 9 (`1` is Home) |
| <kbd>Ctrl</kbd>+<kbd>Q</kbd> | Exit Folio |

### Editing and tools

| Keys | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> | Undo / Redo (also <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>) |
| <kbd>Ctrl</kbd>+<kbd>C</kbd> | Copy selected text |
| <kbd>Ctrl</kbd>+<kbd>F</kbd> | Find in document |
| <kbd>F3</kbd> / <kbd>Shift</kbd>+<kbd>F3</kbd> | Next / previous match (also <kbd>Ctrl</kbd>+<kbd>G</kbd>) |
| <kbd>V</kbd> / <kbd>H</kbd> | Select tool / Pan (hand) tool |
| <kbd>N</kbd> / <kbd>T</kbd> | Sticky note tool / Text box tool |
| <kbd>Delete</kbd> | Delete the selected annotation or form field |
| <kbd>Esc</kbd> | Exit active tool, clear selection, or leave read mode |

### Viewing, modes, and workspace

| Keys | Action |
|---|---|
| <kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>7</kbd> | Switch mode (Read, Annotate, Edit, Forms &amp; Sign, Pages, Protect, Convert) |
| <kbd>Ctrl</kbd>+<kbd>+</kbd> / <kbd>Ctrl</kbd>+<kbd>-</kbd> | Zoom in / out (also <kbd>Ctrl</kbd> + mouse wheel) |
| <kbd>Ctrl</kbd>+<kbd>1</kbd> / <kbd>Ctrl</kbd>+<kbd>2</kbd> / <kbd>Ctrl</kbd>+<kbd>0</kbd> | Actual size / Fit width / Fit page |
| <kbd>Page Down</kbd> / <kbd>Page Up</kbd> | Next / previous page |
| <kbd>F11</kbd> | Toggle full screen |
| <kbd>Ctrl</kbd>+<kbd>K</kbd> | Command palette |
| <kbd>Ctrl</kbd>+<kbd>,</kbd> | Settings (theme, **Folio Azure** or Windows accent, shortcuts, updates) |
| <kbd>?</kbd> or <kbd>Ctrl</kbd>+<kbd>/</kbd> | Keyboard shortcuts overlay |

## Privacy

- **No account, no telemetry.** Folio contains no sign-in flow, analytics, or crash-reporting trackers.
- **Offline by design.** Viewing, annotating, editing, OCR, conversion, redaction, and digital signing all run locally on your machine.
- **Only two network requests ever occur.** The GitHub Releases update check (toggleable in *Settings → About*), and certificate/CRL lookups needed when verifying digital signatures.
- **Hardened Electron sandbox.** `contextIsolation` and `sandbox` are enabled behind a strict Content Security Policy (`app://-`).
- **Safe converters.** Office files open read-only with macros disabled, and HTML files print with scripts and network access turned off. Operations touch only files you select.

## FAQ

### Is Folio free and open source?
Yes. Folio is completely free for personal and commercial use and released under the [MIT License](LICENSE), with no subscription, watermark, or feature paywall.

### Does Folio upload my PDFs to the cloud?
No. Every PDF stays on your PC. Viewing, text editing, form filling, redaction, compression, conversion, and Windows OCR all execute locally.

### Can Folio be used as a free Adobe Acrobat alternative on Windows 11?
Yes. Folio covers the everyday Acrobat workflows — reading, commenting, editing text and images, Fill &amp; Sign, AcroForm authoring, PKCS#7 digital signatures, permanent redaction, AES-256 passwords, organizing/merging/splitting pages, PDF/A-2b conversion, OCR, and Office export — in a native-feeling Windows 11 Fluent interface.

### Does Folio work on Windows 10?
Yes. Folio builds for 64-bit Windows 11 and Windows 10 (version 1809+). On Windows 10, Fluent surfaces fall back cleanly to solid neutral colors.

### How do I permanently redact sensitive information in a PDF offline?
Open the PDF in **Protect** mode (<kbd>Alt</kbd>+<kbd>6</kbd>), mark text or areas manually (or use **Find text to mark** for phrases, emails, SSNs, phone numbers, dates, or credit cards), then click **Apply redactions**. Folio removes the underlying text, image pixels, and unreferenced objects when saving the redacted copy.

### How do I set Folio as my default PDF viewer?
After installing, open **Windows Settings → Apps → Default apps**, search for `.pdf`, and choose **Folio**.

## Build from source

Prerequisites: Windows (x64), [Node.js](https://nodejs.org) 20+ (CI uses Node 24), and `pnpm`.

```powershell
git clone https://github.com/ujjawal30/folio.git
cd folio
pnpm install
pnpm dev
```

The first dev start can take up to a minute while Vite prepares PDFium WebAssembly. Common commands:

```powershell
pnpm typecheck     # Typecheck Node main and Web renderer targets
pnpm build         # Build production bundles into out/
pnpm test          # Run unit, integration, and end-to-end suites (requires build)
pnpm dist          # Package the Windows x64 NSIS installer into dist/
```

> [!NOTE]
> On Windows PowerShell, if running `pnpm` is blocked by execution policy, use `pnpm.cmd` (or `corepack pnpm`).

### Running tests

`pnpm test` runs three suites in sequence via [`test/run.mjs`](test/run.mjs) (see [`test/README.md`](test/README.md) and [`test/e2e/README.md`](test/e2e/README.md)):

| Suite | Command | Scope &amp; requirements |
|---|---|---|
| **Unit** | `pnpm test:unit` | Pure Node checks in `test/unit/*.mjs` (no Electron or external tools) |
| **Integration** | `pnpm test:integration` | PKCS#7 signing &amp; certificate trust validation in `test/integration/` (requires `openssl` on `PATH`) |
| **End-to-end** | `pnpm test:e2e` | Drives the built app in `out/` over CDP across scenarios in `test/e2e/scenarios/` (run `pnpm build` first) |

Additional targeted commands:

```powershell
pnpm test:parity                      # Verify every command and tool is wired into a mode or chrome
pnpm test -- --suite unit,integration # Run only unit and integration suites
pnpm test:e2e -- --only tabs,view     # Run selected e2e scenarios by filename
pnpm test:e2e:shots                   # Capture light/dark x 100/125/150% screenshot matrix
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for system internals and [docs/RELEASING.md](docs/RELEASING.md) for the release pipeline.

```mermaid
flowchart LR
  UI["Renderer<br/>React and Fluent UI"] <-->|"window.api"| Main["Main process<br/>files, signing, updater"]
  UI <-->|"IPdfEngine"| PDF["Worker<br/>PDFium WebAssembly, pdf-lib"]
  Main --> Win["Windows<br/>OCR, scanning, Office"]
```

## Known limits

Before relying on Folio for formal legal or archival workflows, note the current limitations:

- A large vector shape that only partly lies under a redaction mark is covered, not cut. Search the saved copy before sharing.
- Saving a signed PDF from Folio rewrites the file and invalidates existing signatures; Folio warns first.
- Export to Word, Excel, and PowerPoint reconstructs layout by heuristic rules, so complex designs are approximate.
- PDF/A-2b conversion is best effort. Verify archival output with a validator such as veraPDF.
- Hardware scanning uses the Windows WIA dialog and has not yet been tested against a physical scanner.
- Form JavaScript and XFA forms are not supported.

See the full list in [docs/FEATURES.md](docs/FEATURES.md#known-limits).

## Contributing

Contributions are welcome — bug reports, sanitized PDF samples that render incorrectly, docs improvements, and pull requests.

1. For anything larger than a small fix, [open an issue](https://github.com/ujjawal30/folio/issues/new) first to discuss the approach.
2. Fork the repository and create a focused branch.
3. Run `pnpm typecheck`, `pnpm build`, and `pnpm test` locally before pushing (or `pnpm test -- --suite unit,integration` for non-UI changes). When adding a command or tool, wire it into [`src/renderer/src/commands/modes.ts`](src/renderer/src/commands/modes.ts) so `pnpm test:parity` passes.
4. Summarize what changed and why in your pull request, with screenshots for UI changes.

[Report a bug or request a feature](https://github.com/ujjawal30/folio/issues/new) · [Browse open issues](https://github.com/ujjawal30/folio/issues)

## Built on

| Layer | Projects |
|---|---|
| **Desktop &amp; UI** | [Electron](https://www.electronjs.org), [React](https://react.dev), [Fluent UI v9](https://react.fluentui.dev), [Zustand](https://zustand.docs.pmnd.rs) |
| **PDF Engine &amp; Editing** | [PDFium](https://pdfium.googlesource.com/pdfium/) via [EmbedPDF](https://www.embedpdf.com), [pdf-lib](https://pdf-lib.js.org), [ProseMirror](https://prosemirror.net) |
| **Signing, Export &amp; Diff** | [node-forge](https://github.com/digitalbazaar/forge), [fflate](https://github.com/101arrowz/fflate), [jsdiff](https://github.com/kpdecker/jsdiff) |

## License

Folio is released under the [MIT License](LICENSE) by [**Ujjawal Gupta**](https://github.com/ujjawal30). Third-party libraries retain their respective open-source licenses.

<sub>Folio is an independent open-source project and is not affiliated with or endorsed by Adobe or Microsoft. Adobe and Acrobat are trademarks of Adobe Inc.; Windows and Microsoft Office are trademarks of Microsoft Corporation.</sub>
