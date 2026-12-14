# Tests

One command runs everything:

```powershell
corepack pnpm build     # the e2e suite tests the built app in out/, so build first
corepack pnpm test
```

`pnpm test` runs the three suites in order, cheapest first, prints a summary and exits non-zero if any of them failed.

| Suite | Where | What it covers | Needs |
|---|---|---|---|
| **unit** | `test/unit/*.mjs` | Pure functions, run under plain Node (for example the update error messages) | Node |
| **integration** | `test/integration/*.mjs` | Signature trust: real certificate chains made with OpenSSL, PDFs signed with them, a local HTTP server standing in for CRL and issuer downloads | Node, `openssl` on `PATH` |
| **e2e** | `test/e2e/` | The built app driven over the DevTools protocol, one scenario per file ([details](e2e/README.md)) | Windows, a build in `out/`, a desktop session |

```powershell
corepack pnpm test:unit
corepack pnpm test:integration
corepack pnpm test:e2e -- --only tabs,view     # e2e takes extra options; see e2e/README.md
corepack pnpm test:parity                      # just the "every command is placed somewhere" check
corepack pnpm test -- --suite unit,integration # any mix of suites
corepack pnpm test -- --bail                   # stop at the first failing suite
```

## How a test is recognised

A test is a Node script that prints `PASS  name` / `FAIL  name` lines (a `SKIP  name` line is counted but never fails) and exits non-zero when anything failed.
`test/run.mjs` runs every `.mjs` file in `test/unit` and `test/integration`, so **a new test is a new file in the right folder**: no list to update.

The runner fails a file that exits non-zero, that prints a `FAIL` line, or that prints no `PASS` line at all (a test that checks nothing must not look green).

## Not tests

`tools/` holds scripts for investigating by hand. They are not run by `pnpm test`:

- `tools/diagnose-signature.mjs <file.pdf>`: runs the app's signature steps on one PDF and says where they stop.
- `tools/dump-signature-appearance.mjs <file.pdf>`: prints how each signature field's appearance is built.
- `tools/e2e-shots.mjs` (`pnpm test:e2e:shots`): runs the e2e suite for each theme and display scale and keeps the screenshots in `test/e2e/shots/` (git-ignored).

## Continuous integration

`.github/workflows/ci.yml` runs two parallel jobs on `windows-latest` for every pull request targeting `master` and every push to `master`:

- `Typecheck, Unit & Integration`: runs `pnpm typecheck`, `unit`, and `integration` tests.
- `Build & E2E`: runs `pnpm build` and the `e2e` suite.

To block merging pull requests when either job fails, enable GitHub branch protection (or a repository ruleset) on `master` requiring both `Typecheck, Unit & Integration` and `Build & E2E` status checks.

## Environment notes

- The integration suite has one check that reads Acrobat's own trust list (`%APPDATA%\Adobe\Acrobat\DC\Security\addressbook.acrodata`). It is skipped, and reported as skipped, on a machine without Acrobat, such as a CI runner.
- The e2e suite starts Electron with `FOLIO_TEST=1` and a throwaway user-data folder; it never touches your recent files or settings. It listens for DevTools on port 9444 (`--port` changes it), so two e2e runs cannot overlap.
- The integration suite builds a small bundle into `test/integration/.build-trust/` (git-ignored) so the app's main-process code can run under plain Node.
