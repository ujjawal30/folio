<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/hero-dark.png">
    <img src="assets/hero-light.png" alt="Folio: the PDF studio for Windows 11" width="100%">
  </picture>
</h1>

<p align="center">
  <a href="https://github.com/ujjawal30/folio/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/ujjawal30/folio?style=flat-square&color=e4441a&label=release"></a>
  <a href="https://github.com/ujjawal30/folio/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/ujjawal30/folio/total?style=flat-square&color=e4441a&label=downloads"></a>
  <a href="https://github.com/ujjawal30/folio/actions/workflows/draft-release.yml"><img alt="Build" src="https://img.shields.io/github/actions/workflow/status/ujjawal30/folio/draft-release.yml?style=flat-square&label=build"></a>
  <a href="package.json"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-brightgreen?style=flat-square"></a>
  <img alt="Windows 11 x64" src="https://img.shields.io/badge/Windows%2011-x64-0078D4?style=flat-square&logo=windows11&logoColor=white">
</p>

<h3 align="center">
  <a href="#install">Install</a>
  <span> · </span>
  <a href="#what-folio-does">Features</a>
  <span> · </span>
  <a href="#keyboard-shortcuts">Shortcuts</a>
  <span> · </span>
  <a href="#privacy">Privacy</a>
  <span> · </span>
  <a href="docs/FEATURES.md">Feature reference</a>
  <span> · </span>
  <a href="#build-from-source">Build</a>
</h3>

<p align="center">
  <a href="https://github.com/ujjawal30/folio/releases/latest"><img alt="Download Folio for Windows" src="https://img.shields.io/badge/Download%20Folio-e4441a?style=for-the-badge&logo=windows11&logoColor=white" height="40"></a>
</p>

Folio is an open-source PDF app for Windows that does the whole job in one window: read, mark up, edit text, fill and sign forms, rearrange pages, protect, redact and convert. If you have been looking for an Adobe Acrobat alternative that needs no subscription or account, this is built for you. It looks and behaves like a Windows 11 app, follows your theme and accent colour, and keeps your documents on your own PC. Nothing is uploaded.

## What Folio does

The document window has seven modes, one key apart (<kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>Alt</kbd>+<kbd>7</kbd>). Each mode shows only the tools for that job, with the settings for the tool in your hand in a side panel.

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/annotate-dark.png">
        <img src="docs/screenshots/annotate-light.png" alt="Annotate mode with highlights, a note, a shape and a text callout, and the comments list beside the page">
      </picture>
      <h4>Annotate</h4>
      Highlight, underline, strike through, add notes, text boxes, shapes, stamps and measurements. Every comment is listed, searchable and filterable.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/edit-dark.png">
        <img src="docs/screenshots/edit-light.png" alt="Edit mode with a paragraph selected and the font, size, list and spacing controls open">
      </picture>
      <h4>Edit</h4>
      Change text in place with real font, size, colour, list and spacing controls. Move, resize and rotate pictures and shapes. Add headers, footers, watermarks and Bates numbers.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/forms-dark.png">
        <img src="docs/screenshots/forms-light.png" alt="Forms and signing mode with a service agreement and its fillable fields highlighted">
      </picture>
      <h4>Forms and signing</h4>
      Fill real form fields, add signatures and initials, build your own forms, and sign with a digital ID. Signatures in every file you open are checked for you.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/redact-dark.png">
        <img src="docs/screenshots/redact-light.png" alt="Protect mode finding every email domain on a page and marking three redactions">
      </picture>
      <h4>Protect and redact</h4>
      Find a phrase or a kind of personal data, mark every match, then apply. The text, the image pixels and the hidden data under the marks are removed from the saved file.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/pages-dark.png">
        <img src="docs/screenshots/pages-light.png" alt="Pages mode showing a grid of page thumbnails with one selected">
      </picture>
      <h4>Pages</h4>
      See every page at once. Reorder by dragging, rotate, delete, insert, replace, extract, split, or combine several files into one.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/palette-dark.png">
        <img src="docs/screenshots/palette-light.png" alt="The command palette listing commands and tools that match the word sign">
      </picture>
      <h4>Command palette</h4>
      <kbd>Ctrl</kbd>+<kbd>K</kbd> finds any command, tool, recent file, page or bookmark. Start typing and press Enter.
    </td>
  </tr>
</table>

### The seven modes

| Mode | Use it to |
|---|---|
| **Read** | View in one or two pages, fit width or height, zoom to an area, snapshot, read aloud, search, full screen |
| **Annotate** | Mark up text, draw, add notes, stamps and measurements, compare two versions of a file |
| **Edit** | Change text and pictures, add headers, footers, watermarks, backgrounds, links, buttons and attachments |
| **Forms & Sign** | Fill forms, add signatures and initials, prepare a form, sign and validate with digital IDs |
| **Pages** | Organize, insert, replace, extract, split and combine |
| **Protect** | Passwords and permissions (AES-256), true redaction, remove hidden information, PDF/A |
| **Convert** | Create PDFs from images, text, web pages and Office files; export to images, Word, Excel, PowerPoint and text; scan with OCR; reduce file size |

The [feature reference](docs/FEATURES.md) describes every tool in detail.

## Install

1. Open the [latest release](https://github.com/ujjawal30/folio/releases/latest).
2. Download **Folio-&lt;version&gt;-setup.exe** and run it.
3. Pick an install folder. The default is per-user, so you do not need administrator rights.

The installer registers Folio as a viewer for `.pdf` files (`com.folio.app.pdf`). To make it your default, use *Windows Settings → Apps → Default apps*.

> [!NOTE]
> The installer is not code-signed yet, so Windows SmartScreen may warn the first time (choose *More info*, then *Run anyway*). Updates are verified against the SHA-512 in each release's `latest.yml`.

Folio updates itself: it looks for a new version in the background, downloads it quietly, and shows an **Update** button in the title bar. You choose when to restart.

**Works best with**

- Microsoft Word, Excel or PowerPoint installed, to turn Office files into PDFs (or LibreOffice as a fallback)
- A Windows OCR language for text recognition (English is on most PCs)
- A scanner with a Windows WIA driver, to scan straight into a PDF

## Keyboard shortcuts

Press <kbd>?</kbd> or <kbd>Ctrl</kbd>+<kbd>/</kbd> in the app for the full searchable list. Every command that is not fixed can be rebound in *Settings → Shortcuts* (<kbd>Ctrl</kbd>+<kbd>,</kbd>).

### File and tabs

| Keys | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>O</kbd> | Open a file |
| <kbd>Ctrl</kbd>+<kbd>S</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> | Save / Save as |
| <kbd>Ctrl</kbd>+<kbd>P</kbd> | Print |
| <kbd>Ctrl</kbd>+<kbd>D</kbd> | Document properties |
| <kbd>Ctrl</kbd>+<kbd>T</kbd> / <kbd>Ctrl</kbd>+<kbd>W</kbd> | New tab / Close tab |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd> | Reopen closed tab |
| <kbd>Ctrl</kbd>+<kbd>Tab</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Tab</kbd> | Next / previous tab |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>9</kbd> | Go to tab 1 to 9 (`1` is Home) |
| <kbd>Ctrl</kbd>+<kbd>Q</kbd> | Exit Folio |

### Editing and tools

| Keys | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> | Undo / Redo |
| <kbd>Ctrl</kbd>+<kbd>C</kbd> | Copy selected text |
| <kbd>Ctrl</kbd>+<kbd>F</kbd> | Find in document |
| <kbd>F3</kbd> / <kbd>Shift</kbd>+<kbd>F3</kbd> | Next / previous match (also <kbd>Ctrl</kbd>+<kbd>G</kbd>) |
| <kbd>V</kbd> / <kbd>H</kbd> | Select tool / Pan (hand) tool |
| <kbd>N</kbd> / <kbd>T</kbd> | Note tool / Text box tool |
| <kbd>Delete</kbd> | Delete the selected annotation or form field |
| <kbd>Esc</kbd> | Leave the tool, clear the selection, or exit read mode |

### Viewing, modes and workspace

| Keys | Action |
|---|---|
| <kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>7</kbd> | Switch workbench mode (Read, Annotate, Edit, Forms & Sign, Pages, Protect, Convert) |
| <kbd>Ctrl</kbd>+<kbd>+</kbd> / <kbd>Ctrl</kbd>+<kbd>-</kbd> | Zoom in / out (also <kbd>Ctrl</kbd> + mouse wheel) |
| <kbd>Ctrl</kbd>+<kbd>1</kbd> / <kbd>Ctrl</kbd>+<kbd>2</kbd> / <kbd>Ctrl</kbd>+<kbd>0</kbd> | Actual size / Fit width / Fit page |
| <kbd>Page Down</kbd> / <kbd>Page Up</kbd> | Next / previous page |
| <kbd>F11</kbd> | Full screen |
| <kbd>Ctrl</kbd>+<kbd>K</kbd> | Command palette |
| <kbd>Ctrl</kbd>+<kbd>,</kbd> | Settings |
| <kbd>?</kbd> or <kbd>Ctrl</kbd>+<kbd>/</kbd> | Keyboard shortcuts |

## Privacy

- **No account, no telemetry.** There is no sign-in and no analytics or crash-reporting code in the app.
- **Files stay on your PC.** Opening, editing, OCR, conversion and signing all happen locally.
- **Two kinds of network traffic.** The GitHub Releases update check (switch it off in *Settings → About*), and certificate/CRL lookups needed to validate a digital signature.
- **A locked-down window.** Context isolation and the sandbox are on, behind a strict Content Security Policy (`app://-`).
- **Careful converters.** Office files open read-only with macros disabled. Web pages are printed with scripts and network disabled. Saving and conversion only touch files you chose.

## Build from source

You need Windows (x64), [Node.js](https://nodejs.org) 20+ (Node 24 is used in CI) and pnpm.

```powershell
git clone https://github.com/ujjawal30/folio.git
cd folio
pnpm install
pnpm dev
```

The first start can take up to a minute while Vite prepares PDFium. Other scripts:

```powershell
pnpm typecheck     # Typecheck Node main and Web renderer targets
pnpm build         # Build production bundles into out/
pnpm test          # Run unit, integration, and e2e suites (requires build)
pnpm dist          # Package the Windows x64 NSIS installer into dist/
```

> [!NOTE]
> On Windows PowerShell, if running `pnpm` is blocked by execution policy, invoke `pnpm.cmd` (or `corepack pnpm`) instead.

### Running tests

`pnpm test` executes the three suites in order via [`test/run.mjs`](test/run.mjs) (see [`test/README.md`](test/README.md) and [`test/e2e/README.md`](test/e2e/README.md) for details):

| Suite | Command | Scope & Requirements |
|---|---|---|
| **Unit** | `pnpm test:unit` | Pure Node checks in `test/unit/*.mjs` (no Electron or external tools) |
| **Integration** | `pnpm test:integration` | PKCS#7 signing & certificate trust validation in `test/integration/` (requires `openssl` on `PATH`) |
| **End-to-end** | `pnpm test:e2e` | Drives the built app in `out/` over CDP across scenarios in `test/e2e/scenarios/` (run `pnpm build` first) |

Additional targeted commands:

```powershell
pnpm test:parity                     # Verify every command and tool is wired into a workbench mode or chrome
pnpm test -- --suite unit,integration # Run only unit and integration suites
pnpm test:e2e -- --only tabs,view    # Run selected e2e scenarios by filename
pnpm test:e2e:shots                  # Capture theme and DPI screenshot matrix to test/e2e/shots/
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the app is put together and [docs/RELEASING.md](docs/RELEASING.md) for shipping a version.

```mermaid
flowchart LR
  UI["Renderer<br/>React and Fluent UI"] <-->|"window.api"| Main["Main process<br/>files, signing, updater"]
  UI <-->|"IPdfEngine"| PDF["Worker<br/>PDFium WebAssembly, pdf-lib"]
  Main --> Win["Windows<br/>OCR, scanning, Office"]
```

## Known limits

Before relying on Folio for formal legal or archival workflows, note the current limitations:

- A large vector shape that only partly lies under a redaction mark is covered, not cut. Search the saved copy before you share it.
- Saving a signed file from Folio rewrites it, which breaks the signature; Folio warns first.
- Export to Word, Excel and PowerPoint rebuilds layout by rules, so it is approximate.
- PDF/A-2b conversion is best effort. Check results with a validator such as veraPDF.
- Scanning requires a physical WIA-compatible scanner and has not been run against real scanner hardware yet.
- Form JavaScript and XFA forms are not supported.

The [feature reference](docs/FEATURES.md#known-limits) has the full list.

## Contributing

Contributions are welcome, including bug reports, sanitized PDF test cases that misbehave, documentation improvements, and pull requests.

1. For anything larger than a small fix, [open an issue](https://github.com/ujjawal30/folio/issues/new) first to discuss the change.
2. Fork the repository and create a focused branch from your target branch.
3. Run `pnpm typecheck`, `pnpm build`, and `pnpm test` locally before pushing (or `pnpm test -- --suite unit,integration` for non-UI changes). If you add a command or tool, place it in [`src/renderer/src/commands/modes.ts`](src/renderer/src/commands/modes.ts) so `pnpm test:parity` passes.
4. Explain what changed and why in your pull request, and include screenshots for UI changes.

[Report a bug or suggest a feature](https://github.com/ujjawal30/folio/issues/new) · [Browse open issues](https://github.com/ujjawal30/folio/issues)

## Built on

Folio stands on the work of these open-source projects:

| Layer | Projects |
|---|---|
| **Desktop & UI** | [Electron](https://www.electronjs.org), [React](https://react.dev), [Fluent UI v9](https://react.fluentui.dev), [Zustand](https://zustand.docs.pmnd.rs) |
| **PDF Engine & Editing** | [PDFium](https://pdfium.googlesource.com/pdfium/) via [EmbedPDF](https://www.embedpdf.com), [pdf-lib](https://pdf-lib.js.org), [ProseMirror](https://prosemirror.net) |
| **Signing, Export & Diff** | [node-forge](https://github.com/digitalbazaar/forge), [fflate](https://github.com/101arrowz/fflate), [jsdiff](https://github.com/kpdecker/jsdiff) |

## License

Folio is released under the **MIT License** (see [`package.json`](package.json) for project metadata), created by [**Ujjawal Gupta**](https://github.com/ujjawal30). Third-party libraries and components retain their respective open-source licenses.

<sub>Folio is an independent open-source project and is not affiliated with or endorsed by Adobe or Microsoft. Adobe and Acrobat are trademarks of Adobe Inc.; product and company names are trademarks of their respective owners.</sub>
