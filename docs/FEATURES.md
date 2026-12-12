# Folio feature reference

Detailed per-feature reference for Folio: what each tool does, how it behaves, keyboard shortcuts, and current limits. For the overview, see the [README](../README.md); for internals and source layout, see [ARCHITECTURE.md](ARCHITECTURE.md); for running tests, see [test/README.md](../test/README.md).

**On this page:** [Window and navigation](#window-and-navigation) · [Read](#read) · [Annotate](#annotate) · [Edit](#edit) · [Forms and signing](#forms-and-signing) · [Pages](#pages) · [Protect](#protect) · [Convert](#convert) · [Saving and undo](#saving-and-undo) · [Settings](#settings) · [Keyboard shortcuts](#keyboard-shortcuts) · [Known limits](#known-limits)

Limits that matter are called out where a feature is described and collected [at the end](#known-limits); where a limit says "not tried", it was not tested.

## Window and navigation

- **Tabs in the title bar.** Home first, then pinned tabs, then documents, tool pages and Settings. Drag to reorder; pin, close others, close to the right, reopen a closed tab, duplicate, and an all-tabs list. The **+** menu opens a new tab or document. A dot on a tab means unsaved changes. Tab titles come from the PDF's *Title* when it has one. Documents reopen at the next start if you leave that switched on.
- **Home.** A greeting, one search box over your files and tools (Enter runs the first match, files first), **Open file**, a **Pick up where you left off** card for the newest recent file, and **Quick tasks** you choose yourself. Below, **Files**, **Starred** and **Tools** tabs, as a grid grouped by day or a list. Recent files show a thumbnail of the first page; a password-protected file shows an icon and a padlock instead of a preview. Drop a PDF anywhere in the window to open it.
- **Command palette** (<kbd>Ctrl</kbd>+<kbd>K</kbd>). Commands, tools, recent files, pages of the open document, bookmarks and settings. Prefixes narrow it: `>` commands only, `@` bookmarks, `#` go to a page, `/` search the document. <kbd>?</kbd> or <kbd>Ctrl</kbd>+<kbd>/</kbd> lists every shortcut.
- **Activity.** A button in the title bar lists running jobs with progress, with Cancel where the work can stop (text recognition), and Show or Show in folder when a job finishes.
- **The document window** has:
  - a **workbench bar** with the seven modes (<kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>7</kbd>), each with its own tools;
  - banners for what matters about the file: protected, signed, a form, a saved copy;
  - a **Navigator** at the left (Pages, Bookmarks, Comments, Fields, Search, Signatures);
  - an **Inspector** at the right showing, in this order, the selected annotation or object, the armed tool's options and open panel, or the document's details;
  - a **status bar** with the page box, page size, protection, layout, zoom and previous view.
- **Task pages.** Tools that make files (Create a PDF, Combine files, Convert to PDF, Scan & OCR, Prepare a form, Compare files) open in a tab of their own with a page of choices. A tool that works on a document, opened with no document, shows a landing page with a drop target and your recent files.
- **Selecting text** shows a strip under the selection; **right-clicking a page** opens a menu.
- **Appearance.** Follows the Windows theme (or a choice of light or dark) and accent colour. Surfaces are solid Fluent greys. Windows high-contrast themes are supported, and every control can be reached with the keyboard with a visible focus ring.
- **Updates.** An installed Folio checks for a newer version in the background and shows an **Update** button when one is ready. See [RELEASING.md](RELEASING.md#in-app-auto-updater-behavior).

## Read

- PDFium (WebAssembly) renders pages in a worker: a continuous page list, page navigation, thumbnails, selectable and copyable text, find with highlights, document properties, and password-protected files.
- **Views.** Single page, two pages, cover page, scrolling on or off, actual size, page level, fit width, fit height, fit visible content, rotate view, marquee zoom, previous view, snapshot to the clipboard, read mode and full screen. Zoom with <kbd>Ctrl</kbd> + mouse wheel.
- **Tools.** Select, Pan, Zoom to area, Snapshot.
- **Read aloud** uses the Windows voice. **Print** (<kbd>Ctrl</kbd>+<kbd>P</kbd>) draws the pages through the Windows print dialog.
- **Search** lists every match; <kbd>F3</kbd> and <kbd>Shift</kbd>+<kbd>F3</kbd> step through them. It is not incremental: a 500-page document takes about two seconds before results appear.
- **Bookmarks.** The Navigator shows the document's bookmarks as a tree (top level open); choosing one goes to its page. Entries that point outside the file are greyed out. Editing is under [Pages](#pages).

## Annotate

- **Mark up text.** Highlight, underline, strike through and wavy underline on selected text, in a choice of colours.
- **Comment.** Sticky notes and text boxes (double-click to edit).
- **Draw.** Pen, line, arrow, rectangle, ellipse, and stamps (Approved, Draft, Confidential, Completed, For comment, Void).
- **Edit what you drew.** Click an annotation to select it: move, resize, change colour or size, add a comment, delete (the floating bar or <kbd>Delete</kbd>). The Inspector shows its properties.
- **Comments panel.** Lists every annotation with author and date, grouped by page, with search and filter; edit and delete from there, or add a comment as a sticky note. There are no threaded replies, because the engine has none. New comments are stamped with your Windows account name as the author.
- **Measure.** Distance (drag; hold <kbd>Shift</kbd> for a straight 45° line), perimeter and area (click each corner, then double-click or press <kbd>Enter</kbd>; <kbd>Backspace</kbd> takes back a corner, <kbd>Esc</kbd> drops the shape). A readout follows the pointer. The shape is a normal line or closed outline with a text label ("3.01 ft", "Perimeter 36.1 ft", "Area 24 ft²") and the same words in its comment, so other readers show them too; moving, deleting and undoing treat shape and label as one. Set the scale as "1 [in, cm, mm or pt] on the page = N [mm, cm, m, km, in, ft, yd or mi]", or draw along something of known length and type its real size. The scale is a setting of the app, not stored in the file. Checked against a 3 × 2 inch rectangle, results were within the accuracy of the mouse (3.01 in for 3 in).
- **Compare files** (Review group). The open document is the newer one; pick the older. The two are compared word by word in reading order: a list of what was added (click to go there) and removed, with word counts, and a button that highlights the added text in green (one undo step).

## Edit

**Text**

- **Edit text.** Click a paragraph to edit it in place. Text is grouped into blocks (paragraphs, headings, labels). The editor has font (a standard font or any installed TrueType font), size, colour, bold, italic, underline, superscript and subscript, bullets and numbering, left, centre, right and justified alignment, line and paragraph spacing, and horizontal scale. Move a block by its outline, resize its width, scale it from a corner, or rotate it. Undo restores the original.
- **Add text.** Click anywhere to place a new block; the tool returns to Select after one use.

**Pictures and shapes**

- Select vector shapes, pictures and shadings on the page; move, resize, rotate, delete and change their order, together with text blocks in one selection. Replace a picture, or add one from a file.

**Page content** (each opens as a form in the Inspector)

- **Header and footer, Watermark, Bates numbering.** Text with `{page}`, `{pages}` and `{date}` fields, placed in a chosen position, on all pages or a range, including turned pages. They are marked as page artifacts, so one change to a header, footer or watermark applies to every page that carries it.
- **Background.** A colour or picture behind the pages, with an opacity, on all pages or a range.
- **Add link.** To a web address, mail, phone or text message, or to a page. Links have a style (invisible, underline or box, with colour). Right-click a link to open, copy, edit or delete it.
- **Add button.** A captioned button that goes to a web address, mail, phone number or page of the document when clicked.
- **Attach file.** Embeds a file in the PDF.

## Forms and signing

- **Fill.** Fillable fields appear as real inputs: single and multi-line text, check boxes, radio buttons, drop-down lists and list boxes. A banner says when a document is a form, with a switch to highlight fields.
- **Fill & Sign marks.** Typed text, check mark, cross, dot, rectangle, line and date, placed on the page as page content.
- **Signatures and initials.** Create one by drawing, typing or using a picture. It is saved on this computer and can be placed on the page or in a signature field. This is a picture of a signature, not a certified one; for that, see below.
- **Prepare a form.** Drag to place text fields, check boxes, radio buttons, drop-down lists, list boxes, buttons, date fields, image fields and signature fields (or click for a standard size). Radio buttons with the same group name are one choice. Select fields to move, resize, align and arrange them, rename them, mark them Required or Read only, change text size and background, edit the choices of a list, or delete them. A Fields pane lists them all, and Preview tries the form. Everything undoes.
- **Sign with a digital ID.** Use a `.pfx` or `.p12` file. Folio writes PKCS#7 detached signatures (`adbe.pkcs7.detached`, SHA-256), the kind Acrobat and other readers validate, either invisible or in a box you drag on the page showing the signer, date, reason and location. "Create a new one" makes a self-signed ID (RSA 2048) saved as a password-protected `.pfx`; other people see that nobody else vouches for who you are. The signed copy is saved as a new file and opened; Folio does not edit it in place.
- **Check signatures.** Every PDF you open is checked. A banner says whether the signatures still hold, or that the file changed after signing. Details list the signer, certificate, date, reason and whether the signature covers the whole file. Folio then asks whether a trusted certificate vouches for the signer: it builds a path from the signer to a trusted anchor, checks every certificate as of the signing time, and consults the issuers' revocation lists. The signature box on the page shows the result with a green check or a red cross. You can import trusted certificates from a file, or from an existing Acrobat installation's trust list.
- Saving a signed file from Folio rewrites it, which makes its signatures invalid; a notice says so first.

## Pages

- **Organize.** A grid of every page. Click to select, <kbd>Ctrl</kbd>+click to add, <kbd>Shift</kbd>+click for a range, <kbd>Ctrl</kbd>+<kbd>A</kbd> for all, or choose All, Odd or Even. The slider sizes the thumbnails. Rotate left or right, delete, and reorder by dragging (or the move earlier and later buttons). Hover a page for quick rotate and delete.
- **Insert** pages from another PDF (choose which pages and where) or blank pages; **Replace** pages with pages from another file.
- **Extract** pages into a new document in its own tab, optionally removing them from the original.
- **Split** into files every N pages, by page ranges, or one per page. You choose the folder and nothing is overwritten.
- **Combine files.** Add PDFs, put them in order, optionally take only some pages of each, and get one new document. Password-protected files can be unlocked in the page.
- **Bookmarks.** Add a bookmark for the page you are on (beside the selected one, or at the top level), rename, move up or down, indent under the bookmark above or move out of its parent, and delete with its children. Every other entry is kept exactly as it was, including destinations other than a page and web or file actions.
- Annotations and form values travel with their pages, and every page change can be undone, including after saving earlier edits.

## Protect

- **Passwords and permissions.** A password to open and/or an owner password with permissions (printing, high-quality printing, editing, page changes, comments and signing, form filling, copying, screen readers), using 256-bit AES. The change applies to the open document, can be undone, and is written when you save.
- **Restrictions are honoured by Folio itself.** Opened without its owner password, the comment, Fill & Sign, redact and page tools refuse what the owner has not allowed, and text cannot be selected if copying is not. The lock button opens the protection settings, where the owner password lifts the restrictions for the session, changes the protection or removes it. The owner password is kept in memory while the tab is open.
- **Redact.** Mark text by selecting it, or any area by dragging. Marks are red boxes with an optional overlay text (such as `[REDACTED]`) and a fill colour you choose; the panel lists them with Remove, Remove all and **Apply**.
- **Find and redact.** Search for a word or phrase (optionally matching case), or for kinds of personal information: Social Security numbers, email addresses, phone numbers, credit card numbers (checked with the Luhn test) and dates. Every match is marked in one step, and one Undo removes them all.
- **Apply redactions** removes what is under the marks for good. Text characters are deleted from the page content, image pixels under the mark are erased (JPEG and other images are decoded and rewritten), shapes mostly under a mark are removed, and comments, links and form fields under a mark go with it (a removed field's value too). The file is then cleaned of objects nothing refers to, so the old content is not left in the saved file. It can be undone until the tab is closed. Because applying changes the file, Folio saves the result as a copy and leaves the original as it was.
- **Remove hidden information.** The panel first inspects the file and shows how much of each kind it holds: document information and XMP metadata, attached files, comments and markup, JavaScript, thumbnails and private application data, bookmarks. Pick what to remove; form fields and links stay. It can also run as part of applying redactions.
- **PDF/A.** Checks the file against the usual reasons it is not PDF/A-2b (fonts not embedded, CMYK colour, LZW data, scripts, attachments, encryption, missing identification and colour profile) and converts where that can be done without redrawing pages: adds the PDF/A identification and matching XMP and Info metadata, embeds the sRGB output intent (the profile that comes with Windows), removes scripts, launch actions, attachments, XFA and password protection, makes annotations print, and adds a file identifier.

## Convert

- **Create PDF.** Add any mix of files and get PDFs in new tabs, or one combined PDF: pictures (PNG, JPEG, GIF, BMP, WebP, fitted to US Letter or A4), plain text (`.txt`, `.md`, `.log`; monospaced and wrapped), web pages (`.html`, `.htm`), Word (`.doc`, `.docx`, `.docm`, `.rtf`, `.odt`), Excel (`.xls`, `.xlsx`, `.xlsm`, `.csv`, `.ods`) and PowerPoint (`.ppt`, `.pptx`, `.pptm`, `.pps`, `.ppsx`, `.odp`). Also a blank page, or a scan.
  - Text and web pages are printed by a hidden Chromium window with scripts and network access switched off, so remote images, styles and fonts are not fetched.
  - Office files are opened read-only by Word, Excel or PowerPoint through COM, with macros disabled, links not updated and nothing added to recent files, then saved as PDF. Each file takes several seconds because the program has to start. If an Office program is missing and LibreOffice is installed, LibreOffice is used (not tried). Only files chosen in the dialog can be converted.
- **Export PDF.**
  - *Images:* PNG or JPEG for every page or a range, at 72, 150 or 300 dpi, into a folder you pick (nothing is overwritten).
  - *Word (`.docx`):* headings, paragraphs (hyphenated line ends joined), bullet lines, simple tables, pictures, and bold, italic, colour and font family, rebuilt from where text sits. Two-column pages are read down each column in turn. Optionally Word itself does the conversion (it opens visibly and asks you to confirm).
  - *Excel (`.xlsx`):* one sheet per page. Lines that break into aligned columns become cells; numbers (`1,234.50`, `(45.00)` as −45, `14%` as 0.14) are stored as numbers; other text goes in column A.
  - *PowerPoint (`.pptx`):* one slide per page, either looking exactly like the page (a picture with the page's text hidden underneath so it can be searched) or rebuilt as editable text boxes and pictures.
  - *Plain text (`.txt`):* reading order with a blank line between paragraphs.
  - All of these were opened in the real Word, Excel and PowerPoint to check they load cleanly.
- **Scan & OCR.**
  - *Scan:* "Scan a page…" opens the Windows scan dialog (Windows Image Acquisition), where you pick the scanner, colour and resolution; "Add image files…" takes PNG, JPEG, GIF, BMP or WebP. Pages wait in a list; choose US Letter, A4 or the image's own size (from its resolution, 150 dpi if unknown). The PDF opens in a new tab.
  - *Recognize text:* reads each page with the OCR engine built into Windows (`Windows.Media.Ocr`, run through PowerShell; nothing is downloaded or sent anywhere) and adds the words as an invisible layer, so the page looks the same but can be searched, selected and copied. Choose the language, all pages or a range, and whether to skip pages that already have text. A long run can be stopped, and Undo removes the text layer. Rotated pages are handled.
- **Reduce file size.** Four settings: No quality loss, High quality (print), Balanced and Smallest file (screen). The lossy ones scale images down so their longer side is at most 2800, 1800 or 1200 pixels and re-encode photographs as JPEG at 85%, 72% or 55%. Line art and screenshots (images with few colours) are only scaled, losslessly. All settings drop unused objects, deflate streams that were stored uncompressed, and write object streams; an option also removes hidden information. The result replaces the open document (undoable) and the panel reports before and after sizes. If nothing gets smaller it says so and changes nothing. On a generated 9 MB test file with three large images, Balanced gave 0.67 MB and Smallest 0.19 MB.

## Saving and undo

- <kbd>Ctrl</kbd>+<kbd>S</kbd> saves over the file, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> saves a copy. A dot on the tab and a filled Save button show unsaved changes. Saving rewrites the whole file rather than appending an update, so file size and byte layout change.
- <kbd>Ctrl</kbd>+<kbd>Z</kbd> and <kbd>Ctrl</kbd>+<kbd>Y</kbd> undo and redo annotations, form fields and page changes. Folio keeps up to 200 steps, and drops the oldest snapshots of whole files past about 400 MB.
- Closing a tab or the window with unsaved changes asks Save, Don't save or Cancel. A failed save or open shows a sheet with a way forward (try again, save a copy) rather than a toast that fades.
- Saving keeps a password-protected file protected. A combined document is not protected, even if its first file was. Applying redactions or removing hidden information on a protected file saves the result without its protection (a notice says so); use Protect to set it again.
- Documents made by extracting or combining have no file yet, so Save asks where to put them.

## Settings

<kbd>Ctrl</kbd>+<kbd>,</kbd> or the app menu opens Settings as a tab of its own. Sections: **Appearance** (theme, accent colour: Folio orange or your Windows accent, compact spacing, reduce motion), **Viewing** (zoom, page view), **Units**, **Tools** (choose the quick tasks on Home), **Files** (reopen documents at start, clear recent files), **Shortcuts** (change the keys of any command that is not fixed; conflicts and reserved keys are refused), **Trust and signatures** (trusted certificates) and **About** (version, update state, **Check for updates**, the start-up check switch).

## Keyboard shortcuts

Press <kbd>?</kbd> or <kbd>Ctrl</kbd>+<kbd>/</kbd> in the app for the live searchable list. Rebindable shortcuts can be customized in **Settings → Shortcuts** (<kbd>Ctrl</kbd>+<kbd>,</kbd>).

### File and tabs

| Keys | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>O</kbd> | Open a file |
| <kbd>Ctrl</kbd>+<kbd>S</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> | Save / Save as |
| <kbd>Ctrl</kbd>+<kbd>P</kbd> | Print |
| <kbd>Ctrl</kbd>+<kbd>D</kbd> | Document properties |
| <kbd>Ctrl</kbd>+<kbd>T</kbd> / <kbd>Ctrl</kbd>+<kbd>W</kbd> | New tab / Close tab |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd> | Reopen closed tab |
| <kbd>Ctrl</kbd>+<kbd>Tab</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Tab</kbd> | Next / previous tab (also <kbd>Ctrl</kbd>+<kbd>PageDown</kbd> / <kbd>PageUp</kbd>) |
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>9</kbd> | Go to tab 1 to 9 (`1` is Home, `9` is last tab) |
| <kbd>Ctrl</kbd>+<kbd>Q</kbd> | Exit Folio |

### Editing and tools

| Keys | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> | Undo / Redo (also <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>) |
| <kbd>Ctrl</kbd>+<kbd>C</kbd> | Copy selected text |
| <kbd>Ctrl</kbd>+<kbd>F</kbd> | Find in document |
| <kbd>F3</kbd> / <kbd>Shift</kbd>+<kbd>F3</kbd> | Next / previous match (also <kbd>Ctrl</kbd>+<kbd>G</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>G</kbd>) |
| <kbd>V</kbd> / <kbd>H</kbd> | Select tool / Pan (hand) tool |
| <kbd>N</kbd> / <kbd>T</kbd> | Note tool / Text box tool |
| <kbd>Delete</kbd> / <kbd>Backspace</kbd> | Delete the selected annotation or form field |
| <kbd>Esc</kbd> | Exit active tool, clear selection, close search, or leave Read mode |

### Viewing

| Keys | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>+</kbd> / <kbd>Ctrl</kbd>+<kbd>-</kbd> | Zoom in / out (also <kbd>Ctrl</kbd> + mouse wheel) |
| <kbd>Ctrl</kbd>+<kbd>1</kbd> | Actual size (100%) |
| <kbd>Ctrl</kbd>+<kbd>2</kbd> | Fit width |
| <kbd>Ctrl</kbd>+<kbd>0</kbd> | Fit page |
| <kbd>Page Down</kbd> / <kbd>Page Up</kbd> | Next / previous page |
| <kbd>F11</kbd> | Toggle full screen |

### Modes and workspace

| Keys | Action |
|---|---|
| <kbd>Alt</kbd>+<kbd>1</kbd> to <kbd>7</kbd> | Switch workbench mode (Read, Annotate, Edit, Forms & Sign, Pages, Protect, Convert) |
| <kbd>Ctrl</kbd>+<kbd>K</kbd> | Command palette (`>` commands, `@` bookmarks, `#` page, `/` search) |
| <kbd>Ctrl</kbd>+<kbd>,</kbd> | Settings |
| <kbd>?</kbd> or <kbd>Ctrl</kbd>+<kbd>/</kbd> | Keyboard shortcuts overlay |

## Known limits

**Files and pages**

- Combining files: only the base file keeps its form fully fillable (the first file with a form, else the first file). Fields from other files keep their look, but radio groups and fields with a parent may stop being fillable, because PDFium does not carry that structure across. Bookmarks of the other files are dropped.
- Page changes keep a copy of the whole file for undo, so very large documents use a lot of memory.
- Saving rewrites the whole file, so a file's size and byte layout change.
- Text selection works per line, and fit width uses the widest page.

**Turned pages (`/Rotate`)**

- Editing text is not available on them. Underline, strike through and wavy underline there are ink lines, not text-markup annotations, so other readers show them as drawings; text-markup annotations of those kinds that other software put on a turned page may be drawn wrongly (PDFium draws them along the page's own axes).

**Annotate and Edit**

- Edit text works in Western European characters only, and reflows within a block rather than across blocks. Character spacing is not supported. Text editing replaces the original font with a standard font or an installed TrueType face, so lines can look slightly different.
- Measure: the readout is only as exact as the pointer, so zoom in for precision. The scale is not stored in the file and is not written as Acrobat's measurement data, so other readers treat measurements as ordinary line and polygon annotations (not tried in Acrobat). A measurement shape cannot be resized (draw a new one). Areas assume an outline that does not cross itself. There is no separate list of measurements with totals (the Comments list shows them).
- Compare: text only (not pictures or layout), word by word with a cap on how different the files may be; removed text is listed by its page in the older file rather than shown on the page.

**Forms and signing**

- Form JavaScript, calculations, formatting and XFA forms are not supported. Field tooltips are not saved. Signature fields show nothing until signed (the editor outlines them).
- Signing: no time stamps from a time-stamp authority, no certified (author) signatures, no signing of an existing empty signature field (the sign tool adds a new one). Password-protected files need their protection removed before signing. Signing was tested here with self-signed IDs; signature trust verification is covered against multi-level OpenSSL CA chains and CRLs in `test/integration/trust.mjs`.
- Checking signatures: revocation is checked through CRLs only (no OCSP), and there are no timestamp tokens, long-term validation data or RSA-PSS. Only RSA signer keys with SHA-1, SHA-256, SHA-384 or SHA-512 digests are checked.

**Protect**

- Redaction: a vector shape that only partly lies under a mark and is larger than about twice the covered part (a table border, a page background, half of a big drawing) is covered by the mark's fill but not cut, so its outline data stays in the file. Content inside form XObjects, and annotation appearance streams other than the ones removed, is not searched for shapes. On a turned page, text under a mark is removed but shapes are only covered, and a warning says so. Text that is only an image (a scan) is covered but not recognised; run OCR first.
- Hidden information: optional content (layers), form field values (outside redaction) and XFA data are left alone. Permission flags are not enforced by other software that ignores them. A file opened with its owner password shows as unrestricted, because PDFium reports the owner's view.
- PDF/A: a best-effort conversion, not a validator. It cannot embed missing fonts or convert CMYK colour (those stop it and are listed), and it does not check every rule (font metrics, CIDSet and similar). Check results with a validator such as veraPDF before relying on them; none was available here, so no output was certified.
- After Remove hidden information or Apply redactions, the file is written by `pdf-lib` with object streams; page content is unchanged.

**Convert**

- Create: Excel files print with Excel's own page setup, so a wide sheet can span many pages. Password-protected Office files cannot be converted. HTML pages that depend on scripts or remote content look different.
- Export: a PDF stores where each letter goes, not paragraphs or tables, so layout is rebuilt by rules and is approximate. Tables are found only when text lines up in columns with wide gaps; cells that wrap onto several lines become several rows; merged cells, borders and shading are not recreated. Fonts come across by name only. Pictures are re-encoded as PNG (at most 2000 pixels) and vector drawings are not exported. Scanned pages export as one picture plus any recognised text, so run OCR first. Right-to-left and vertical text are not handled. The Word route (Word doing the conversion) was tested up to Word's confirmation prompt but never completed unattended.
- OCR: needs a Windows OCR language (English is on most PCs; add others under *Settings, Time & language, Language & region*) and reads one language at a time. The invisible text is written in Helvetica, so characters outside Western European text become question marks in the searchable layer (the page itself is untouched). Handwriting, very small text and skewed scans read poorly, and Windows reports no confidence, so there is no review step. Pages are read at about 300 dpi, at most 4000 pixels on the long side.
- Scanning: goes through the Windows scan dialog one page at a time, with no document feeder loop and no in-app settings. **The scan path was only tested as far as reporting that no scanner is attached; a real scan has not been run.**
- Reduce file size: only plain 8-bit RGB and grey images without masks are rewritten (transparency, indexed or CMYK colour, or other filters are left as they are); JPEG recompression drops embedded colour profiles; identical images stored twice are not merged; fonts are not subset; a file that is already tightly packed may not shrink.

**Bookmarks**

- A new bookmark opens the page fitted to the window (no chosen position or zoom), and choosing one goes to its page, not the exact position. Entries that open other files, web addresses or run actions do nothing when chosen, but are kept when others are edited. Bookmarks cannot be reordered by dragging (use the buttons).

**Performance**

- When last measured on the development machine, a cold start put Home on screen in about 2.7 s (the goal is 2.0 s) and a warm start in about 0.1 s.
