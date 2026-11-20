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
| `PanelHeader` | The title row of a docked panel (back, title, actions, close) |
| `FormSection`, `ApplyBar` | A titled group of controls, and the sticky Cancel / Apply footer of an option form |
| `Kbd` | A keyboard shortcut as key caps |
| `Sheet` | The one dialog wrapper, in three widths. `alert` makes it a question (outside clicks do not dismiss it), `onSubmit` makes it a form. Use it only for what must block |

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
