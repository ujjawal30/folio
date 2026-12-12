# End-to-end tests

Checks that drive the **built** app (`out/`) over the Chrome DevTools Protocol. They exist so the
redesign (see `../../../FOLIO_REDESIGN_PLAN.md`) can change every pixel of the chrome without losing a feature.
This is one of three suites; see [`../README.md`](../README.md) for the others and for how CI runs them.

```
pnpm build                                   # the tests run the built app, not the source
pnpm test:e2e                                # all scenarios
pnpm test:e2e -- --only tabs,view            # scenarios whose file name contains one of these words
pnpm test:e2e -- --theme light --scale 1.5   # light theme at 150% display scaling (0 = the machine's own)
pnpm test:parity                             # just the parity check
pnpm test:e2e:shots                          # screenshot matrix: dark/light x 100/125/150 percent (tools/e2e-shots.mjs)
```

Each run starts the app with `FOLIO_TEST=1` (which exposes `window.__studio`, the store and engine hooks) and a
temporary `--user-data-dir`, so it never touches your real recent files or settings. Only the process it started
is stopped at the end.

## Layout

| Path | What it is |
|---|---|
| `run.mjs` | The runner: launches the app once, runs every scenario in order, prints PASS/FAIL, exits non-zero on failure |
| `lib/app.mjs` | `launchApp()`: spawns Electron, connects over CDP; `eval`, `run`, `waitFor`, `click`, `screenshot`, `close` |
| `lib/pdfs.mjs` | Makes the small test PDFs (report, invoice, notes, secret) with pdf-lib |
| `scenarios/NN-name.mjs` | One scenario per file: `export default { name, async run({ app, check, pdfs, work, openDoc, shot }) }` |

## The parity check (`scenarios/00-parity.mjs`)

The safety net for "every feature stays". It reads the live command registry, the tool list, the app menus and the
mode table (`src/renderer/src/commands/modes.ts`) and fails if:

- a command is not placed in a workbench mode, the fixed chrome (app menu, workbench bar, Navigator, status bar),
  the app menu, or the reviewed palette-only list;
- a tool (hidden ones too) is not opened from some mode, or an in-panel option form is unreachable;
- one of the quick palette's page tools (note, highlight, pen, signature, ...) is not in a mode;
- the mode table names a command that does not exist.

When you add a command, add it to `modes.ts` in the same change, or the test says where it is missing.

## Writing a scenario

- Use `openDoc(path)` to open a PDF and get its tab id; every scenario starts with only the Home tab open.
- Drive features through the stores and commands (`window.__studio.commands.runCommand('pages.insertBlank')`,
  `__studio.edits.addAnnotation(...)`), not through pixel positions, so a scenario passes whatever the toolbar
  looks like. Use `app.click(x, y)` only when the click itself is what is being tested.
- Put code that runs in the page in an arrow function passed to `app.run(fn, arg)`; it must be self-contained
  (it is sent as text). Pass values in as `arg`.
- Wait with `app.waitFor(fn, arg)`, never a fixed sleep for something you can observe. After clicking a
  controlled input, wait for the page to show the new state before the next click.
- Files a scenario saves go in `work` (a temp folder deleted at the end). Copy a test PDF there first.
- Call `await shot('name')` where a screenshot is worth keeping; it only writes a file when `--shots` is given.

## Not covered yet

The first set covers start-up, tabs, view, pages, annotate and save, protect, redact, create, and preferences.
Still to add, alongside the redesign phase that moves their entry points: form filling and authoring, Fill & Sign
and digital signing, export (needs a save dialog), compress, compare, combine output, scan (no hardware here),
OCR, text and image editing, comments panel, bookmarks.
