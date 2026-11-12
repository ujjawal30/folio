# Folio

A Windows 11 styled PDF viewer and editor built with Electron, Vite, React and Fluent UI. Milestones 1 (shell and viewer), 2 (comments, forms, Fill & Sign, saving), 3 (organize, combine, split, extract, insert), 4 (protect, redact, remove hidden information) 5 (reduce file size, scan, OCR) 6 (create and convert) 7 (digital signatures, edit text, compare, PDF/A, form authoring) 8 (measure, bookmarks panel) and 9 (turned pages, bookmark editing) are done. See `../ELECTRON_PLAN.md` for the plan and `../ACROBAT_REPLICATION_PLAN.md` for the feature map.

## Run it

pnpm 11 is not installed globally on this machine, so use it through Corepack:

```bash
corepack pnpm install
corepack pnpm dev          # development with hot reload (the first start takes up to a minute while Vite optimises PDFium)
corepack pnpm build        # production build into out/
corepack pnpm typecheck
corepack pnpm dist         # Windows installer into dist/ (see note below)
```

`pnpm dist` runs electron-builder, which looks for a `pnpm` executable on `PATH`. If you have not installed pnpm globally (`corepack enable` or `npm i -g pnpm`), put a `pnpm.cmd` containing `@echo off` / `corepack pnpm %*` on `PATH` for that command.

The installer is unsigned and uses the default Electron icon.

## What works

**Viewing (milestone 1)**
- Tabs in the title bar (Mica backdrop, light/dark follows Windows), a pinned Home tab, drag to reorder, middle-click to close.
- Home: recent files with thumbnails (pin, remove, clear) and the tool grid built from the tool registry.
- **Window frame (first two steps of the move to Acrobat's layout, see `../ACROBAT_UI_MIGRATION_PLAN.md`):** one row at the top with a **Menu** button (every command, in Acrobat's order), Home, the tabs, and a **Create** button. Tabs are Home, **All tools** (every tool, grouped as Acrobat groups them, with "Find any tool"), a tab per tool opened with no file (it shows the tool's panel greyed out and a **Select a file** button, and turns into the document once a file is chosen), and the documents, each with a favourite star (a starred file is a pinned recent file). The old menu strip is gone from this frame; page operations are under Menu, Pages for now. **Home** has a welcome header with a search box, a left list (Recent, Starred, Your computer), a quick-actions card (tools you can add or remove from the All tools page's ⋯ menu), and the recent files as a grid or a list (name, location, opened, size) with select boxes, stars, "Remove from recent" and **Clear recent**.
- **Document window:** a **command bar** (tabs All tools, Edit, Convert, E-Sign that open a tool panel on the left; undo and redo; a **Find text or tools** box; Read aloud; Save; Print), a floating **quick palette** (Select and Pan, Add a comment, Highlight, Draw with line, arrow, rectangle, circle and stamps, Type text and marks, Sign, and a ⋯ menu for Redact, Measure and Edit text; below it pin, colour and thickness for the current tool), and a **right rail** with Comments, Bookmarks and Pages panels, the page navigator, Page display (actual size, page level, fit width, Read mode, Full screen) and zoom. A page-size read-out sits at the bottom left. **Comments** lists comments grouped by page (collapsible) with search, a type filter, an "Add a comment" box (adds a sticky note on the page being read) and a ⋯ menu per comment; **Pages** shows large thumbnails with a hover toolbar (rotate both ways, delete), a blue plus between pages to insert a blank page, an add-page button and a ⋯ menu; **Bookmarks** has a close button in the new layout. **View modes (Page display menu, the rail's rotate button, the palette and the right-click menu):** Single-page and Two-page view, Show cover page (the first page alone), Enable scrolling (off shows one page or pair at a time; the wheel and PageUp/PageDown turn them), Actual size, Zoom to page level, Fit to width, Fit height, Fit visible content (measures where the page's content lies and slides to it), a **Rotate view** that turns the view without changing the file (drawing, selecting and form placing still land in the right spot), **Marquee zoom** (drag a rectangle to zoom into it; a click zooms in a step), **Previous view** (back to where a jump started, with its zoom), and **Snapshot** (drag a rectangle to copy it to the clipboard as a picture). Esc leaves the area tools. **Tool panels:** with a document open, a tool opens its panel on the left (a back arrow returns to the tool list): Edit, Organize pages, Convert, Compress, E-Sign, Protect, Redact, Use a certificate, Add a stamp and Measure. Some options now open inside the panel instead of a dialog: **Compress** (the four presets, remove hidden information, Reduce file size), **Header and footer** (left, centre and right text for the header and the footer, with {page}, {pages} and {date}), **Watermark** (text, size, opacity, angle, colour), **Bates numbering** (before and after text, start, digits, position) and the **Stamps palette**; each of the three text tools can be limited to some pages, works on turned pages, and is one undoable step. Without a document the same panel is shown greyed beside a line about the tool and a Select a file button. **Protect with password** (open password, owner password and permissions, unlock, remove protection), **Remove hidden information**, **Find text and redact**, **Apply redactions** and the **export options** (Word, PowerPoint, Excel, images, text, with pages and per-format settings, in the Convert panel) are also forms inside the panels now; choosing them from the Menu opens the panel on that form. Digital signing and validation, PDF/A, Extract pages and Split are still dialogs (and the old frame, `localStorage['pdf-studio.shell']='old'`, keeps all its dialogs). **Tool pages:** Create a PDF (also Convert to PDF), Combine files, Scan & OCR, Prepare a form and Compare files open as their own tab with a page of choices, like Acrobat's. Create a PDF offers Single file, Multiple files (optionally joined into one PDF), Scanner, Clipboard (a picture or text) and Blank page; Combine files has a list or grid with Move Up, Move Down, Remove, a page range per file, Add files and Add open files; Scan & OCR takes a file (or opens the scan dialog) and then recognizes its text; Prepare a form starts from a file or a blank page (and can arm the signature field); Compare files takes an old and a new file (from disk or from the open files) and shows the usual comparison result. Web page is not offered, because conversion runs with the network off. Selecting text shows a strip under it (comment, highlight, underline, strikethrough, squiggly, mark for redaction, Copy text, Edit text), and right-clicking a page opens a menu (Add a comment, Add bookmark, Sign yourself, Select, Pan, Copy, Print, Find, Document properties, Edit PDF, Add text). Redact, Measure, Edit text, Prepare form and signature placing still show their own bar under the command bar until their tool panels are built. Print draws the pages as pictures through the Windows print dialog; Read aloud uses the Windows voice and reads from the current page. The previous frame is still available (`localStorage['pdf-studio.shell'] = 'old'`, then reload) until the migration is finished.
- Appearance: follows Windows light/dark by default, and the Windows accent colour is the brand colour. **Menu, Preferences** (Ctrl+K) can lock it to light or dark, choose the units for page sizes and measuring (inches, centimetres, millimetres, points), and set how documents open (zoom, one or two pages, whether the page size shows at the bottom left). Keyboard: Tab reaches every control with a visible focus ring, cards and rows open with Enter or Space, and the tab strip moves with the arrow keys. Windows high-contrast themes are supported. Surfaces are solid Fluent greys (the Mica backdrop did not render reliably on the test machine).
- Viewer: PDFium WebAssembly rendering in a worker, continuous page list, zoom, page navigation, thumbnails, a bookmarks panel, selectable and copyable text, find with highlights, document properties, password-protected files.

**Comments and markup (milestone 2)** — Comment button in the toolbar
- Highlight, underline, strike-through and squiggly underline on selected text.
- Sticky notes with comments, text boxes, freehand pen, rectangle, ellipse, line, arrow, and stamps (Approved, Draft, Confidential, Completed, For comment, Void).
- Click an annotation to select it: move, resize, change colour or size, add a comment, delete (floating bar or Delete key). Double-click to edit text.
- Comments panel lists every annotation in the document with author and date; search, edit and delete from there.

**Forms and signing (milestone 2)** — Fill & Sign button in the toolbar
- Fillable fields appear as real inputs: text (single and multi-line), check boxes, radio buttons, drop-down lists and list boxes. A bar says when a document is a form, with a switch to highlight fields.
- Fill & Sign adds typed text, check marks, crosses and the date. Create a signature by drawing it, typing it or using an image; it is saved on this computer and placed on the page or in a signature field.

**Organizing pages (milestone 3)** — Organize button in the toolbar, or the Pages menu
- A grid of every page. Click to select, Ctrl+click to add, Shift+click for a range, Ctrl+A for all. The thumbnail size slider makes the grid bigger or smaller.
- Rotate left or right, delete, and reorder by dragging pages (or the move earlier/later buttons). Hover a page for quick rotate and delete.
- Insert pages from another PDF (choose which pages and where) or blank pages.
- Extract pages into a new document that opens in its own tab, optionally removing them from the original.
- Split into files every N pages, by page ranges, or one per page; you choose the folder and nothing is overwritten.
- Combine files (File menu, or the Combine tool on Home): add PDFs, put them in order, optionally take only some pages of each, and get one new document. Password-protected files can be unlocked in the dialog.
- Every page change can be undone (Ctrl+Z), including after saving earlier edits; annotations and form values travel with their pages.

**Protect (milestone 4)** — Protect menu, the lock button in the toolbar, or the Protect tool
- Password to open and/or an owner password with permissions (printing, high-quality printing, editing, page changes, comments and signing, form filling, copying, screen readers), using 256-bit AES. The change is made to the open document, can be undone, and is written when you save.
- The restrictions are honoured by Folio itself: with a document opened without its owner password, the comment, Fill & Sign, redact and page tools refuse what the owner has not allowed (and text cannot be selected if copying is not allowed). The lock button opens the protection settings, where the owner password lifts the restrictions for the session, changes the protection or removes it.
- The owner password is kept in memory while the tab is open, so the owner keeps full access after later changes.

**Redaction (milestone 4)** — Redact button in the toolbar, or the Protect menu
- Mark text by selecting it, or mark any area by dragging. Marks show as red boxes with an optional overlay text (such as [REDACTED]) and a fill colour of your choice; click a mark to change its fill, edit its overlay text, or delete it.
- Find text: a word or phrase, or kinds of personal information (Social Security numbers, email addresses, phone numbers, credit card numbers checked with the Luhn test, dates). Every match is marked in one step (one Undo removes them all).
- Apply redactions removes what is under the marks for good: text characters are deleted from the page content, image pixels under the mark are erased (JPEG and other images are decoded and rewritten), shapes mostly under a mark are removed, and any comments, links and form fields under a mark are removed with it (a removed field's value goes with it). The file is then cleaned of objects nothing refers to, so the old content is not left behind in the saved file. It can be undone until the tab is closed.
- Optionally also removes hidden information in the same step (below).

**Remove hidden information (milestone 4)** — Protect menu or the Protect tools
- The dialog first inspects the file and shows how much of each kind it holds: document information fields and XMP metadata, attached files, comments and markup, JavaScript, thumbnails and private application data, bookmarks. Pick what to remove. Form fields and links stay.

**Reduce file size (milestone 5)** — File menu, or the Compress tool
- Four settings: No quality loss, High quality (print), Balanced, Smallest file (screen). The lossy ones scale images down so their longer side is at most 2800, 1800 or 1200 pixels and re-encode photographs as JPEG at 85%, 72% or 55%. Line art and screenshots (images with few colours) are never turned into JPEG: they are only scaled down, losslessly.
- All settings drop unused objects, deflate streams that were stored uncompressed and write the file with object streams. An option also removes hidden information (metadata, attachments, scripts, private data).
- The result replaces the open document (undoable) and the dialog reports the before and after sizes. If nothing gets smaller it says so and changes nothing. On a generated 9 MB test file with three large images, Balanced gave 0.67 MB and Smallest 0.19 MB.

**Scan & OCR (milestone 5)** — File menu, or the Scan & OCR tool on Home
- Make a PDF from scans or images: "Scan a page…" opens the Windows scan dialog (Windows Image Acquisition), where you pick the scanner, colour and resolution; "Add image files…" takes PNG, JPEG, GIF, BMP or WebP files. Pages wait in a list (remove any), you choose US Letter, A4 or the image's own size (read from the file's resolution, 150 dpi if unknown), and the PDF opens in a new tab.
- Recognize text: reads each page with the OCR engine built into Windows (Windows.Media.Ocr, run through Windows PowerShell; nothing is downloaded or sent anywhere) and adds the words as an invisible layer, so the page looks the same but can be searched (Ctrl+F), selected and copied. Choose the language, all pages or a range, and whether to skip pages that already have text. A long run can be stopped. Undo removes the text layer. Rotated pages are handled.

**Create PDF (milestone 6)** — File menu, or the Create PDF tool on Home
- Add any mix of files and get PDFs in new tabs, or one combined PDF: pictures (PNG, JPEG, GIF, BMP, WebP; fitted to US Letter or A4), plain text (.txt, .md, .log; monospaced, wrapped), web pages (.html, .htm), Word (.doc, .docx, .docm, .rtf, .odt), Excel (.xls, .xlsx, .xlsm, .csv, .ods) and PowerPoint (.ppt, .pptx, .pptm, .pps, .ppsx, .odp).
- Text and web pages are printed by a hidden Chromium window with scripts and network access switched off (remote images, styles and fonts in a page are not fetched). Office files are opened read-only by Word, Excel or PowerPoint through COM, with macros disabled, links not updated and nothing added to the recent files, then saved as PDF; each file takes several seconds because the program has to start. If an Office program is missing and LibreOffice is installed, LibreOffice does the job (that fallback is untested here). Only files chosen in the dialog can be converted.

**Export PDF (milestone 6)** — File menu, or the Export tool
- Images: PNG or JPEG for every page or a page range, at 72, 150 or 300 dpi, into a folder you pick (nothing is overwritten).
- Word (.docx): headings, paragraphs (hyphenated line ends joined), bullet lines, simple tables, pictures and bold, italic, colour and font family are rebuilt from where the text sits on the page. Two-column pages are read down each column in turn. Optionally Microsoft Word itself does the conversion (it opens visibly and asks you to confirm before it turns the PDF into a document).
- Excel (.xlsx): one sheet per page. Lines that break into aligned columns become cells, with numbers (including 1,234.50, (45.00) as -45, and 14% as 0.14) stored as numbers; other text goes in column A.
- PowerPoint (.pptx): one slide per page, either looking exactly like the page (a picture, with the page's text hidden underneath so it can be searched) or rebuilt as editable text boxes and pictures.
- Plain text (.txt): reading order, blank line between paragraphs.
- All of these were opened in the real Word, Excel and PowerPoint to check they load cleanly.

**Digital signatures (milestone 7)** — Protect menu, or the Certificates tool
- Sign with a digital ID file (.pfx or .p12): PKCS#7 detached signatures (adbe.pkcs7.detached, SHA-256), the kind Acrobat and other readers validate. Invisible, or visible: drag a box on the page and it shows the signer's name, date, reason and location. The signed copy is saved as a new file and opened; Folio does not edit it in place.
- No digital ID yet? "Create a new one" makes a self-signed ID (RSA 2048) and saves it as a password-protected .pfx. Other people see that nobody else vouches for who you are.
- Every PDF you open is checked for signatures. A bar under the toolbar says whether they still hold (green), or that the document was changed after signing (red); Details lists the signer, certificate, date, reason and whether the signature covers the whole file. Checked with the app's own code, and a signed file written by the app was verified independently with OpenSSL.
- Saving a signed file from Folio rewrites it, which removes the signature's validity, and a notice says so.

**Edit text (milestone 7)** — Edit menu, or the Edit PDF tool
- Click a line, retype it, press Enter (an empty line deletes it). The old text objects are removed and the new line is placed at the same spot, size and colour, in the standard font nearest the original (sans, serif or monospaced; bold and italic kept). Undo brings it back.

**Compare files (milestone 7)** — File menu, or the Compare tool
- The open document is the newer one; pick the older file. The two are compared word by word in reading order: a list of what was added (click to go there) and removed, with word counts, and a button that highlights the added text in green (one undo step).

**PDF/A (milestone 7)** — File menu, or the PDF standards tool
- Checks the file against the usual reasons it is not PDF/A-2b (fonts not embedded, CMYK colour, LZW data, scripts, attachments, encryption, missing identification and colour profile) and converts it where that can be done without redrawing the pages: adds the PDF/A identification and matching XMP and Info metadata, embeds the sRGB output intent (the profile that comes with Windows), removes scripts, launch actions, attachments, XFA and password protection, makes annotations print, and adds a file identifier.

**Measure (milestone 8)** — Edit menu, or the Measure tool
- Distance: drag from one point to another (hold Shift for a straight 45° line). Perimeter and Area: click each corner, then double-click or press Enter to finish (Backspace takes back the last corner, Esc drops the shape). A running readout follows the pointer while you draw.
- The shape is a normal line or closed outline annotation, with a text label beside it ("3.01 ft", "Perimeter 36.1 ft", "Area 24 ft²") and the same words in the annotation's comment, so other PDF readers show them too. Drawing, moving, deleting and undoing treat the shape and its label as one.
- Scale: set "1 [in, cm, mm or pt] on the page = N [mm, cm, m, km, in, ft, yd or mi]" in the toolbar, or choose "Set from a known length", draw along something whose real size you know and type it in. The scale is remembered between runs; it is a setting of the app, not stored in the PDF, so a measurement keeps the numbers it was made with.
- Checked here against a page with a 3 × 2 inch rectangle: lengths and areas came out within the accuracy of the mouse (3.01 in for 3 in; area 2.00 in² and outline 6.01 in for a 2 × 1 inch shape), and a calibrated scale gave 36.1 ft for a path that works out to 36.0 ft.

**Bookmarks (milestones 8 and 9)** — the bookmark button in the toolbar, or View menu
- Shows the document's bookmarks as a tree (top level open); choosing one goes to its page. Entries that point outside the file are shown greyed out.
- Editing: add a bookmark for the page you are on (beside the selected one, or at the top level), rename (button or double-click), move up or down, make one a sub-bookmark of the one above or move it out of its parent, and delete (with its sub-bookmarks). Every other entry is kept exactly as it was, including destinations other than a page and web or file actions. Each change rewrites the file, so it undoes like a page change.

**Turned pages (milestone 9)**
- Pages with a /Rotate entry (a landscape scan stored as a turned portrait page, say) now take every drawing tool: highlight, underline, strike-through, squiggly, notes, text boxes, shapes, arrows, freehand, stamps, signatures, Fill & Sign text, measurements, redaction marks, and field placing and filling. Everything is drawn where you see it and reads upright. Tested on pages turned 90°, 180° and 270° (text boxes, stamps, rectangles, lines, outlines, freehand, highlights, underline and strike-through, redaction marks, and fields added and filled), and again after saving and reopening; the Measure tool was driven through the toolbar on a 90° page, and notes, ellipses, squiggly lines and signatures use the same paths but were not drawn on every turn.
- How it works, for the curious: text boxes and measurement labels on a turned page are rotated back by the page's turn, pictures (stamps, signatures) are turned back before they are stored, and new form fields are told to turn their text with the page. Underline, strike-through and squiggly on a turned page are drawn as lines (ink) instead of the text-markup type, because PDFium draws that type along the page's own axes, which comes out wrong on a turned page; highlights are the real thing everywhere.

**Prepare form (milestone 7)** — Edit menu, or the Prepare form tool
- Drag to place text fields, check boxes, radio buttons, drop-down lists, list boxes and signature fields (or click for a standard size). Radio buttons placed with the same group name are one choice. Select a field to move, resize, rename it, set Required or Read only, change its text size and background, edit the choices of a list, or delete it (Del). Everything undoes, and fields work in Fill & Sign straight away.

**Saving**
- Ctrl+S saves over the file, Ctrl+Shift+S saves a copy. A dot on the tab and a filled Save button show unsaved changes.
- Undo and redo (Ctrl+Z, Ctrl+Y) cover annotations and form fields.
- Closing a tab or the window with unsaved changes asks Save / Don't save / Cancel.
- Saving keeps a password-protected file protected. A combined document is not protected, even if its first file was. Applying redactions or removing hidden information on a protected file saves the result without its protection (a notice says so); use Protect to set it again.
- Documents made by extracting or combining have no file yet, so Save asks where to put them.

| Shortcut | Action |
|---|---|
| Ctrl+O / Ctrl+W | Open / close tab |
| Ctrl+S / Ctrl+Shift+S | Save / Save as |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+Tab, Ctrl+Shift+Tab, Ctrl+PageDown/Up | Next / previous tab |
| Ctrl++ , Ctrl+-, Ctrl+1, Ctrl+2, Ctrl+0 | Zoom in, out, 100%, fit width, fit page |
| Ctrl+F, F3 / Shift+F3 (Ctrl+G) | Find, next / previous match |
| Ctrl+D | Document properties |
| Esc (in Organize) | Clear the selection, then go back to reading |
| Delete | Delete the selected annotation |
| Esc | Leave the current tool |

## Layout

```
src/main/       Electron main process: window, file dialogs, saving, recents, app:// protocol, CSP,
                signing.ts (digital IDs, CMS signing and checking, with node-forge), ocr.ts, scan.ts and convert.ts (built-in PowerShell scripts for Windows OCR, the WIA scan dialog and Office conversion; Chromium printing for HTML and text)
src/preload/    The typed window.api bridge (contextIsolation and sandbox are on)
src/shared/     IPC types and the tool registry (read by Home and the tool pane)
src/renderer/src/
  engine/       IPdfEngine, the PDFium worker and its client  <- the only code that touches PDF data
                hiddenData.ts: pdf-lib code that inspects and removes hidden information and unused objects
                compress.ts (image and stream recompression), pdfBuild.ts (images to PDF, invisible text layer)
                export/layout.ts (lines, paragraphs, tables, columns) and export/writers.ts (docx, xlsx, pptx, txt),
                pdfa.ts (PDF/A check and conversion)
  store/        workspace (tabs, view state), markup (annotations, fields, history), edits (create, undo, save),
                pages (page changes), security (protect, redact, clean-up), permissions, redaction (find text)
  shell/        Title bar tabs, menu strip, dialogs (password, properties, signature, unsaved changes)
  home/         Home page
  viewer/       Page list, page canvas, text layer, annotation layer, form layer, toolbars, panels
```

The engine is PDFium compiled to WebAssembly (`@embedpdf/pdfium`). Opening, annotations, form fields, saving, encryption and redaction go through EmbedPDF's `PdfiumNative` (`@embedpdf/engines`, MIT). Rendering uses its form-aware renderer; text extraction and search use PDFium directly. `pdf-lib` (MIT) handles the file-structure work PDFium cannot: XMP metadata, attachments, scripts, and dropping unused objects.

## Known limits

- When files are combined, only the base file keeps its form fully fillable. The base is the first file that has a form (or else the first file); fields from other files keep their look, but radio-button groups and fields with a parent field may stop being fillable, because PDFium does not carry that structure across. Document outlines (bookmarks) are not carried across either.
- Page changes keep a copy of the whole file for undo, so very large documents use a lot of memory (the oldest steps are dropped past about 400 MB).
- Turned pages (/Rotate): editing text is still not available on them. Underline, strike-through and squiggly there are ink lines, not text-markup annotations, so other readers show them as drawings. Text-markup annotations of those kinds that other software put on a turned page may be drawn wrongly by the viewer (PDFium draws them along the page's own axes).
- A signature is a picture, not a certified digital signature (that is a later milestone). Form JavaScript and XFA forms are not supported.
- Saving rewrites the whole file rather than appending an update, so file size and byte layout change.
- Redaction limits: a vector shape that only partly lies under a mark and is larger than about twice the covered part (a table border, a page background, half of a big drawing) is covered by the mark's fill but not cut, so its outline data stays in the file. Content inside form XObjects and annotation appearance streams other than those removed is not searched for shapes. Marks can be placed on turned pages and the text under them is removed (checked on pages turned 90°, 180° and 270°), but shapes under a mark on a turned page are only covered, not cut, and a warning says so. Text that is only an image (a scan) is covered but not recognised; OCR comes in milestone 5.
- Hidden information limits: optional content (layers), form field values (outside redaction) and XFA data are left alone, and the permission flags are not enforced by other software that ignores them. Protection of a file opened with its owner password is shown as unrestricted, because PDFium reports the owner's view.
- Text recognition limits: it needs a Windows OCR language (English is present on most PCs; add others under Settings, Time & language, Language & region) and reads one language at a time. The invisible text is written in Helvetica, so characters outside Western European text become question marks in the searchable layer (the page itself is untouched). Handwriting, very small text and skewed scans read poorly, and Windows reports no confidence, so there is no review step. Pages are read at about 300 dpi, at most 4000 pixels on the long side.
- Scanning limits: it goes through the Windows scan dialog one page at a time, so there is no automatic document feeder loop and no in-app settings. **The scan path was only tested to the point of reporting that no scanner is attached (none was available); a real scan has not been run.**
- Reduce file size limits: only plain 8-bit RGB and grey images without masks are rewritten (images with transparency, indexed or CMYK colour, or other filters are left as they are); JPEG recompression drops embedded colour profiles; identical images that are stored twice are not merged; fonts are not subset; the size is judged on the file as PDFium saves it, so a file that is already tightly packed may not shrink.
- Export limits: a PDF stores where each letter goes, not paragraphs or tables, so the layout is rebuilt by rules and is approximate. Tables are found only when text lines up in columns with wide gaps (cells of long prose count as columns of text, not a table); cells that wrap onto several lines become several rows; merged cells, borders and shading are not recreated. Fonts come across by name only, so a font the other program lacks is replaced. Pictures are re-encoded as PNG (at most 2000 pixels) and shapes drawn as vector graphics are not exported. Scanned pages export as one picture plus any recognised text, so run OCR first. Right-to-left and vertical text are not handled. The Word route (Microsoft Word doing the conversion) was tested up to Word's confirmation prompt; I could not complete it unattended.
- Create limits: Excel files print with Excel's own page setup, so a wide sheet can span many pages. Password-protected Office files cannot be converted. HTML pages that depend on scripts or remote content will look different.
- Signature limits: no time stamps from a time-stamp authority, no check of whether a certificate authority is trusted or the certificate was revoked, no certified (author) signatures, no signing of an existing empty signature field (the sign tool adds a new field), and only RSA digital IDs with SHA-1, SHA-256, SHA-384 or SHA-512 can be checked. Password-protected files must have the protection removed before signing. Signing was tested here with self-signed IDs only.
- Edit text limits: the replacement font is one of the standard fonts, not the original, so lines look slightly different; only Western European characters can be typed; one line at a time (no reflowing paragraphs); turned or slanted text and turned pages (/Rotate) are not editable; pictures cannot be edited.
- Compare limits: text only (not pictures or layout), word by word with a cap on how different the files may be, and removed text is listed by its page in the older file rather than shown on the page.
- PDF/A limits: this is a best-effort conversion, not a validator. It cannot embed missing fonts or convert CMYK colour (those stop it and are listed), it does not check every PDF/A rule (font metrics, CIDSet and similar), and the result should be checked with a validator such as veraPDF before being relied on. veraPDF was not available here, so no output was certified.
- Form authoring limits: field tooltips are not saved, signature fields show nothing until signed (the editor outlines them), JavaScript, calculations and formatting are not supported. On a turned page, adding a field rewrites the file (so it undoes as one step) to tell the field to turn its text with the page.
- After "Remove hidden information" or "Apply redactions" the file is written by pdf-lib, which rewrites it with object streams; page content is unchanged.
- Find is not incremental: a 500-page document takes about two seconds before results appear.
- Text selection works per line, and fit width uses the widest page.
- Measure limits: the readout is only as exact as the pointer (zoom in for precision); the scale is not stored in the file, and it is not written as Acrobat's measurement data, so other readers treat these as ordinary line and polygon annotations with a comment and will not re-scale them (not tried in Acrobat); a measurement shape cannot be resized (draw a new one), and moving the label alone leaves the shape where it was. Areas assume a flat outline that does not cross itself.
- Bookmarks limits: a new bookmark opens the page fitted to the window (no chosen position or zoom); choosing one goes to its page, not the exact position or zoom; entries that open other files, web addresses or run actions do nothing when chosen (but are kept when others are edited); you cannot drag bookmarks to reorder them (use the buttons); and combining files still drops the other files' bookmarks.
- Still not built: a separate list of measurements with totals (the Comments list shows them), editing text on turned pages, and carrying bookmarks across when files are combined.
