# Releasing Folio

Packaged copies of Folio check GitHub Releases automatically via `electron-updater`, so shipping a release requires bumping the version, pushing a `v*` tag, and publishing the generated draft release. For internals, see [ARCHITECTURE.md](ARCHITECTURE.md); for running tests before a release, see [test/README.md](../test/README.md).

**On this page:** [Pipeline](#pipeline) · [Prerequisites](#prerequisites-and-configuration) · [Release checklist](#release-checklist) · [Building locally](#building-the-installer-locally) · [Auto-updater behavior](#in-app-auto-updater-behavior) · [Related files](#related-files)

## Pipeline

```mermaid
flowchart LR
  Tag["Push tag v*"] --> CI["GitHub Actions<br/>draft-release.yml"]
  CI --> Dist["pnpm dist<br/>NSIS + blockmap + latest.yml"]
  Dist --> Draft["Draft GitHub Release"]
  Draft --> Publish["Publish Release"]
  Publish --> Updater["In-app auto-updater<br/>(electron-updater)"]
```

## Prerequisites and configuration

- **Repository config**: [`electron-builder.yml`](../electron-builder.yml) configures `publish.provider: github`, `publish.owner: ujjawal30`, and `publish.repo: folio`.
- **Public repository**: Installed apps read GitHub Releases without authentication tokens, so the repository hosting releases must be public.
- **Integrity and code signing**: Updates are verified against the SHA-512 hash in `latest.yml`. Because the installer is not code-signed yet, Windows SmartScreen may warn on a first manual install. Once a code-signing certificate is configured, set `win.publisherName` in [`electron-builder.yml`](../electron-builder.yml) so `electron-updater` verifies the Authenticode publisher as well.

## Release checklist

1. Verify the repository passes checks locally:
   ```powershell
   pnpm typecheck
   pnpm build
   pnpm test
   ```
2. Update `"version"` in [`package.json`](../package.json) (for example `1.0.1`) and commit/merge to your release branch.
3. Create and push a matching tag:
   ```powershell
   git tag v1.0.1
   git push origin v1.0.1
   ```
4. Wait for [`.github/workflows/draft-release.yml`](../.github/workflows/draft-release.yml) (`windows-latest`, Node 24, `pnpm`) to finish:
   - Verifies the tag name matches `v<package.json version>`.
   - Runs `pnpm dist` to package the x64 NSIS installer.
   - Creates a **draft** release named `Folio v<version>` with generated release notes and attaches `*-setup.exe`, `*.blockmap`, and `latest.yml` (plus `.msi` / `.zip` if configured).
5. Open the draft release on GitHub, edit the release notes (these are normalized by [`src/shared/releaseNotes.ts`](../src/shared/releaseNotes.ts) and shown inside the app's update prompt), and **publish** it. Installed apps ignore drafts and prereleases.

## Building the installer locally

```powershell
pnpm dist
```

`electron-builder` writes `dist/Folio-<version>-setup.exe`, `dist/Folio-<version>-setup.exe.blockmap`, and `dist/latest.yml`.

> [!NOTE]
> `electron-builder` invokes `pnpm` from `PATH`. On Windows PowerShell, if `pnpm` is blocked by execution policy or only available via Corepack, run `pnpm.cmd dist` or ensure `pnpm` is shimmed on `PATH`.

## In-app auto-updater behavior

- **Startup check**: Packaged builds wait 10 seconds after launch (`STARTUP_DELAY_MS`), check GitHub Releases for a newer version, and download differential blocks quietly in the background.
- **User prompt**: When an update is ready, an **Update** button appears in the title bar. **Restart now** checks for unsaved documents first, installs, and lets session restore reopen tabs; **Later** installs the update on exit.
- **Settings and logs**: *Settings → About* shows the current update phase, a **Check for updates** button, and a toggle for automatic startup checks. Update diagnostics are written to `update.log` in the app's `userData` directory.
- **Dev and test runs**: Non-packaged runs and `FOLIO_TEST=1` test runs report `unavailable` and never contact GitHub Releases.

## Related files

| File | Purpose |
|---|---|
| [`electron-builder.yml`](../electron-builder.yml) | NSIS installer config, `.pdf` file association, GitHub publish target |
| [`.github/workflows/draft-release.yml`](../.github/workflows/draft-release.yml) | Tag-triggered Windows build and draft GitHub Release workflow |
| [`src/main/updater.ts`](../src/main/updater.ts) | `electron-updater` lifecycle, differential downloads, `update.log` |
| [`src/main/updateMessages.ts`](../src/main/updateMessages.ts) | User-facing failure messages for check and download errors |
| [`src/shared/releaseNotes.ts`](../src/shared/releaseNotes.ts) | Normalizes GitHub Release HTML/Markdown notes for the UI |
| [`src/renderer/src/store/updates.ts`](../src/renderer/src/store/updates.ts) | Renderer update state store |
| [`src/renderer/src/shell/UpdatePrompt.tsx`](../src/renderer/src/shell/UpdatePrompt.tsx) | Title bar update button and restart prompt |
