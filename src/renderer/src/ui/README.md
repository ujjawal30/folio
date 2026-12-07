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
| `PanelHeader` | The title row of a docked panel (back, title, actions, close) |
| `FormSection`, `ApplyBar` | A titled group of controls, and the sticky Cancel / Apply footer of an option form |
| `Kbd` | A keyboard shortcut as key caps |
| `Sheet` | The one dialog wrapper, in three widths. `alert` makes it a question (outside clicks do not dismiss it), `onSubmit` makes it a form. Use it only for what must block |
| `ColorSwatches` | A row of colour dots: `colors` (the ink palette or the redaction fills), named `Colour #RRGGBB` or `Fill #RRGGBB`, pressed when current; `custom` adds an Other colour picker. Mouse down does not take focus, so a page selection survives |
| `OpacityField`, `SizeField` | Opacity as a slider with its percent; a line width or a text size as a select named "Line width" or "Text size" (the current value is always offered) |
| `PropertyGrid`, `PropertyRow` | Labelled properties: label at the left, control at the right; `stacked` puts the label above a control that needs the width (colour dots) |
| `SectionTitle` | The title of a group of controls in a panel: sentence case, semibold. Do not write small capital labels |
| `PanelFrame` | The frame of an Inspector panel: header, a body that scrolls, a footer that stays in view (put an `ApplyBar` there) |
| `Segmented` | Toggle buttons that belong together (bold / italic / underline, the four alignments) in one rounded track, each announced as pressed. Mouse down does not take focus |
| `NumberField` | A number box with a unit after it. `commit: "change"` applies each valid number as typed (a font size); `"blur"` waits for Enter or leaving the box (a position, which rewrites the file) |
| `PageScopeField`, `StampPicker` | "All N pages" or "Only these pages" with a range box; one stamp from a list (select, or a grid) |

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

Colour dots, opacity, sizes, property rows, section titles and the panel frame are built once, in `Properties.tsx`. Screens must not build their own: `test/ui/scenarios/19-kit.mjs` fails if a file outside `ui/` adds a colour-dot row (a button named `Colour …`, `Fill …` or `Background …` in a loop) or a small capital-letter section label (`letterSpacing: '0.04em'`). The files that still do are on an allow-list in that test (empty since O5, so it is now a hard rule), and it may only shrink.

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

An armed tool's colour, opacity, width, text size, stamp and redaction fill are drawn by `viewer/ToolProperties.tsx` from the table `propsOf` in `viewer/toolOptions.ts`. Add a property to a tool there, not in a panel. The quick strip (`layout="strip"`) and the Inspector (`layout="panel"`) read and write the same stores, so they cannot disagree.

### Task forms (phase O3)

A form that does something to the document is `viewer/panels/TaskForm.tsx` with `FormSection`s inside: sections, then notices (errors, results) and a progress bar, then one footer with one primary button named for the result ("Add watermark"). Use `PropertyGrid` for label and control pairs, `ChoiceList` for one choice with explanations, `CheckOption` for a checkbox with a line under it, `PageScopeField` for pages, `ColorSwatches`, `OpacityField` and `SizeField` for the look. `test/ui/scenarios/21-forms.mjs` fails if a form has two primary buttons, uses capital-letter labels, or spills at 280 px.

### What a tool panel holds (phase O4)

A tool's panel in the Inspector (`viewer/panels/ToolPanel.tsx`) is the form that was asked for (or the tool's usual one) and the settings of its mode. It never lists commands: the toolbar has them. A toolbar button that opens a panel sets the panel and the form together (`patchView(tabId, { leftPanel, openForm })`). `test/ui/scenarios/22-panels.mjs` fails if a panel has expanding rows, a back arrow, an OTHER OPTIONS list, or a button named like a toolbar button.

### Checks that guard the panels (phase O6)

`test/ui/scenarios/24-panel-audit.mjs` opens every state of the right-hand dock at 280, 400 and 520 px and fails if anything spills sideways, a control has no name, or the tab order jumps back up the panel. When you add a panel or a form, add its state to the list at the top of that scenario (forms listed in `shared/tools.ts` are picked up on their own). `noUnusedLocals` is on, so an unused import or variable fails `pnpm typecheck`.
