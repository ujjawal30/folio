# Folio UI kit

The shared components every screen builds from, so spacing, shape and states stay the same. Part of the redesign
(`FOLIO_REDESIGN_PLAN.md`, phase R0). Import from `'../ui'`.

| Component | Use it for |
|---|---|
| `Card` | A surface on the canvas. `interactive` adds hover and press, `hero` uses the large radius, `padded` the density padding |
| `IconTile` | An icon on a tinted square (a tool's accent) or circle (`round`) |
| `Eyebrow` | The small capitals line above a title |
| `SectionHeader` | A heading for a group of cards or rows, with a count and actions |
| `EmptyState` | What a list or panel shows when it has nothing, with the next step |
| `HeroBand`, `PageColumn` | The top of a landing page (accent wash) and a centred body column |
| `Chip`, `ChipGroup` | Pill filters or group choices (announced as pressed) |
| `InfoBar` | A banner under the toolbar: info, success, warning or danger, with actions and dismiss |
| `PageHeader` | Full-width header bar for tab pages (PDF tools and Settings): icon tile, title, description, optional toolbar and Close button |
| `PanelHeader` | The title row of a docked panel: the panel's own icon (plain, in the accent), title, actions, close. Every panel passes `icon` |
| `FormSection`, `ApplyBar` | A titled group of controls, and the sticky Cancel / Apply footer of an option form. `summary` says what the button will do; `disabledReason` says why it is off |
| `Kbd` | A keyboard shortcut as key caps |
| `Sheet` | The one dialog wrapper, in three widths. `alert` makes it a question (outside clicks do not dismiss it), `onSubmit` makes it a form. Use it only for what must block |
| `ChoiceList` | A choice among a few options that need an explanation: boxed rows, the chosen one outlined, its own settings under it |
| `ColorSwatches` | A row of colour dots: `colors` (the ink palette or the redaction fills), named `Color #RRGGBB` or `Fill #RRGGBB`, pressed when current; `custom` adds a Custom color picker. Mouse down does not take focus, so a page selection survives |
| `OpacityField`, `SizeField` | Opacity as a slider with its percent; a line width or a text size as a select named "Line width" or "Text size" (the current value is always offered) |
| `PropertyGrid`, `PropertyRow` | Labelled properties: label at the left, control at the right (a text box or select fills its column; a `NumberField` stays short); `stacked` puts the label above a control that needs the width (colour dots) |
| `SectionTitle` | The title of a group of controls in a panel: sentence case, semibold. Do not write small capital labels |
| `PanelFrame` | The frame of an Inspector panel: header, a body that scrolls, a footer that stays in view (put an `ApplyBar` there) |
| `Segmented` | Toggle buttons that belong together (bold / italic / underline, the four alignments) in one rounded track, each announced as pressed. Mouse down does not take focus |
| `NumberField` | A number box with a unit after it. `commit: "change"` applies each valid number as typed (a font size); `"blur"` waits for Enter or leaving the box (a position, which rewrites the file) |
| `Disclosure` | A row that opens more controls under it, in a bordered box. The arrow turns right to down, the button stays pressed and carries `aria-expanded`; `hint` says why it is disabled. Use it for extras most people skip, never a pop-up menu |
| `PanelContext` | After the title bar, only when the panel has something specific to be about and the title bar does not already say it: a semibold line and a muted detail line ("Text block", "3.26 x 0.33 in, page 1"; "audit.pdf, 3 pages"). The Edit panel's selection puts its icon on a tinted tile (`tile`); anywhere else the icon is plain or absent |
| `ActionGrid`, `ActionButton` | Commands on what is selected or open: icon and name, left-aligned, two to a row (`columns={1}` for long names); `danger` for Delete. The one button style for commands in a panel |
| `PositionGrid` | One of the nine places on a page, drawn as a small page of dots; `allowed` limits it (a header has only the top three) |
| `TextStyleFields` (in `viewer/panels`) | Font, size, bold / italic / underline and colour, the same pieces as the Edit panel, for the stamping forms. `fonts: "standard"` offers only the standard PDF fonts; `fields` leaves out what a form cannot honour yet. `FontSizeField` is its size box with a smaller and a larger button |
| `PageScopeField`, `StampPicker` | "All N pages" or "Only these pages" as a two-button track with a range box under it; one stamp from a list (select, or a grid of previews: each stamp in its own colour via `colourOf`) |

## The panel design language (phase 5)

The Edit panel (`viewer/panels/EditPanel.tsx`, `FormatText.tsx`) is the reference. Every panel in the right-hand dock should look
and behave like it, whatever it is for. `EDIT_PANEL_PLAN.md` has the audit of where each panel differs and the conversion order.

**Anatomy of a panel**

1. The panel title bar (`PanelHeader`: the panel's icon, title, close). The icon is the panel's identity and is the same one the tool has on the toolbar and the All tools page. Nothing else lives there.
2. A **context block** only when the panel is about something specific that the title bar does not already say: a selection (what it is, how big, which page), a document
   (name, pages), or a pending action (what will change). A semibold line and a muted detail line, with a plain icon when the kind
   of thing changes (text, shape, picture). Only the Edit panel's selection block puts that icon on a tinted tile; the title bar already
   names every other panel, so a tile there would repeat it.
3. **Sections** (`FormSection`), each with a semibold sentence-case title and a thin rule below. Sub-groups inside a section use a
   smaller muted semibold heading. Never capitals, never a bold line as big as the section title.
4. **Rows** (`PropertyGrid` and `PropertyRow`): a short visible label at the left (one line, ideally under 14 characters), the
   control at the right, filling its column. A control with no label is allowed only when its section title says what it is.
5. A sticky **footer** (`ApplyBar`) only on forms that rewrite the file. It says what will happen in one muted line ("Adds to all 3
   pages") and, when its button is disabled, why.

**Which control for which job**

| The user is… | Use | Not |
|---|---|---|
| Choosing one of 2 to 4 short options (alignment, angle presets, All / Selected pages) | `Segmented` | a native `Select`, radios |
| Choosing one of many (fonts, colours, a long list) | `FontPicker`; `ColorSwatches` (with `custom`); a searchable `Combobox` | a plain `Select` for fonts |
| Choosing one of a few options that need an explanation (compression presets, export formats) | `ChoiceList` | radios hand-built in a form |
| Choosing a place on the page (header position, anchor) | a 3 by 3 position grid | a `Select` of six words |
| Turning one thing on or off | `CheckOption` (with a description line when needed) | an unlabelled checkbox |
| Setting a number with a unit (size, spacing, margin, opacity, position) | `NumberField` (unit after it; `commit: "blur"` when each change rewrites the file; `fill` next to text boxes; `onClear` when an empty box must block the form) | a `Select` of "10 pt, 12 pt, 14 pt" |
| Setting bold, italic, underline and the like | `Segmented` toggles, announced as pressed | separate loose toggle buttons |
| Reaching extra controls that most people skip | `Disclosure` (arrow turns, button stays pressed, a bordered box opens under it) | a pop-up menu; a section that is always open |
| Running a command on the selection (flip, delete, replace) | labelled icon-and-text buttons in a two-column grid | a row of bare icons |
| Running one of a dense family (12 alignments, distribute) | icon-only buttons with tooltips, grouped under small headings, inside a `Disclosure` | twelve labelled buttons |
| Picking a stamp or a picture | a grid of previews | a plain text list |

**Rules**

- Inputs fill their column: a text box is as wide as the select above it.
- A disabled control, or a disabled Apply button, says why in one muted line near it.
- Units follow the choice in Settings (inches, centimetres, millimetres, points), except type sizes, which are always points.
- The same job looks the same in every panel: "Pages" (all or some) is one component, "Position" is one component, text style
  (font, size, bold, italic, underline, colour) is one block.
- Mouse down on a panel control does not take focus away from a selection or caret on the page.
- Check every panel at 280, 400 and 520 px (`24-panel-audit`), in dark and light, before it counts as done.

**How the rules are kept** (phase 5d). Two tests fail when a panel drifts:

- `19-kit` reads the source of the right-hand panels (everything in `viewer/panels`, the inspectors and the Measure controls). It fails on a
  native `Select`, a hand-built radio, a bare `Checkbox`, an outline button or a hand-built section title, and on any `PanelHeader` that is
  not given its `icon`. The few allowances (the three unit pickers in Measure; the status line in Organize pages) are listed in the
  test with their reason, and may only shrink.
- `38-panel-rules` opens the dock in all 21 of its states and checks what the pieces do together: no dropdown but a unit picker, radios
  only in a ChoiceList, a disabled Apply button always has its reason on the line above it, the Apply bar sits on the bottom edge,
  boxes fill their column, row labels are one short line, the title bar has its icon. It first plants a fault of each kind and fails if
  it is not seen, so the rules cannot go blind.
- `24-panel-audit` still checks fit at 280, 400 and 520 px, names, tab order and the icon.

Reviewing the panels side by side: `PANEL_SHOTS=<folder> node test/e2e/run.mjs --only panel-shots` writes a picture of the dock
in each of its 20 states.

## How the app talks back (phase R7)

Pick the quietest way that still gets the message across:

| It is… | Use | Example |
|---|---|---|
| Undoable and the user caused it | A toast with **Undo** (`workspace.notify(intent, text, { label: 'Undo', run })`) | Deleting pages or fields, removing recent files, applying redactions |
| Done and harmless | A plain toast, or nothing when the screen already shows it | Saved, copied |
| Slow (more than about a second) | A job in the **Activity** centre (`store/activity.ts`: `startJob` / `trackOutcome`), cancellable when the work can stop | Reducing size, text recognition, export, combine, print |
| About the state of the open file | An `InfoBar` under the toolbar | This file is signed, this form has fields |
| A failure that blocks the work and can be retried | The **error sheet** (`store/errors.ts`: `failWithSheet(title, error, actions)`): plain reason first, raw message under Details, Try again or Save a copy | A failed save, a file that will not open |
| A failure of one small action | An error toast | Could not change the annotation |
| Irreversible, or needs input first | A `Sheet` whose primary button names the action ("Save", "Open", never "OK") | Save changes?, password required, a wizard step that rewrites the file |

Do not confirm what Undo can reverse: Undo costs the reader less than a question. Do ask before what cannot be reversed.

## Panel pieces (phase O1)

Colour dots, opacity, sizes, property rows, section titles and the panel frame are built once, in `Properties.tsx`. Screens must not build their own: `test/e2e/scenarios/19-kit.mjs` fails if a file outside `ui/` adds a colour-dot row (a button named `Colour …`, `Fill …` or `Background …` in a loop) or a small capital-letter section label (`letterSpacing: '0.04em'`). The files that still do are on an allow-list in that test (empty since O5, so it is now a hard rule), and it may only shrink.

The **specimen page** shows every piece in the two panel shapes (a properties panel and a task form), with a Compact switch. It exists for review and tests only: nothing in the app opens it. In a test run, `window.__studio.uiSpecimen.useSpecimen.setState({ open: true })` shows it.

Rules the components follow, and so should the code around them:

- Colours come from `theme/surfaces.ts` roles, shapes from `theme/tokens.ts` (`radius`, `elevation`), never raw values.
- Heights and padding that change with the density setting use `density.*` (CSS variables defined in `styles.css`);
  durations use `motion.*`, which become 0 for people who ask for reduced motion.
- No layout styles (height, display, position) on `FluentProvider`'s className: Fluent copies it onto the portal
  wrapper for menus and tooltips and the wrapper then covers the window.
- Griffel (`makeStyles`) rejects `borderColor` and selectors that start from a parent's hover; put the hover rule on
  the parent (`':hover .child'`).
- Anything rendered inside a layer with `pointer-events: none` (the annotation layer) inherits it; give floating
  controls there `pointerEvents: 'auto'`.

### Where a tool's properties are drawn (phase O2)

An armed tool's colour, opacity, width, text size, stamp and redaction fill are drawn by `viewer/ToolProperties.tsx` from the table `propsOf` in `viewer/toolOptions.ts`. Add a property to a tool there, not in a panel. The Inspector (and the Redact and Measure panels) draw them; there is no options row under the toolbar, and arming a tool with properties brings the Inspector up on it.

### Task forms (phase O3)

A form that does something to the document is `viewer/panels/TaskForm.tsx` with `FormSection`s inside: sections, then notices (errors, results) and a progress bar, then one footer with one primary button named for the result ("Add watermark"). Use `PropertyGrid` for label and control pairs, `ChoiceList` for one choice with explanations, `CheckOption` for a checkbox with a line under it, `PageScopeField` for pages, `ColorSwatches`, `OpacityField` and `SizeField` for the look. `test/e2e/scenarios/21-forms.mjs` fails if a form has two primary buttons, uses capital-letter labels, or spills at 280 px.

### What a tool panel holds (phase O4)

A tool's panel in the Inspector (`viewer/panels/ToolPanel.tsx`) is the form that was asked for (or the tool's usual one) and the settings of its mode. It never lists commands: the toolbar has them. A toolbar button that opens a panel sets the panel and the form together (`patchView(tabId, { leftPanel, openForm })`). `test/e2e/scenarios/22-panels.mjs` fails if a panel has expanding rows, a back arrow, an OTHER OPTIONS list, or a button named like a toolbar button.

### Checks that guard the panels (phase O6)

`test/e2e/scenarios/24-panel-audit.mjs` opens every state of the right-hand dock at 280, 400 and 520 px and fails if anything spills sideways, a control has no name, or the tab order jumps back up the panel. When you add a panel or a form, add its state to the list at the top of that scenario (forms listed in `shared/tools.ts` are picked up on their own). `noUnusedLocals` is on, so an unused import or variable fails `pnpm typecheck`.
