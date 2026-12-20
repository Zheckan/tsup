<!-- zrub:agents-project-guide:start -->

## Project overview

Tsup is a Manifest V3 Chromium extension that restores the browser's native
right-click image menu ("Copy image", "Save image as...", "Open image in new
tab") on photos on `x.com` and `twitter.com`.

It requests zero browser permissions and has no background service worker,
popup, or options page. A single content script (`src/entries/content.ts`) and
stylesheet (`extension/content.css`) run at `document_start` on X/Twitter pages.

## Important paths and conventions

Source layout follows `docs/project-guides/general-project-guidelines.md`. Read
it before adding or moving files.

- `src/entries/content.ts`: thin entry point that wires the feature to `window`.
  Keep entry points to wiring only.
- `src/features/photo-context-menu/`: owns photo target classification and the
  capture-phase `contextmenu` listener. `mountPhotoContextMenu.ts` is the
  feature's public interface.
- `src/utils/`: product-agnostic helpers such as deterministic ZIP creation.
- `extension/`: `manifest.json`, `content.css`, and icons copied verbatim into
  `dist/`. Any new static file must also be added to `scripts/build.ts` and
  `RELEASE_FILES` in `scripts/package.ts`.
- `scripts/`: build (`build.ts`), release packaging (`package.ts`), version
  selection (`release-version.ts`), and local browser verification
  (`check-extension.py`).
- `docs/`: project guides and the findings ledger.

Conventions:

- Import across folders with `@/` (mapped to `src/*`); use relative imports
  inside a feature or util area.
- Unit tests sit next to their source as `*.test.ts` and run with `bun test`.
- Follow "Readable code" in `docs/project-guides/general-project-guidelines.md`.
  Oxlint enforces braces (`curly`), one declaration per statement (`one-var`),
  no chained assignment (`no-multi-assign`), and no nested ternaries
  (`no-nested-ternary`).
- Prettier uses single quotes, no semicolons, and two-space indent. Oxlint
  denies warnings. TypeScript 7 runs in strict mode.

## Development and verification

```sh
bun install
bun run verify        # lint, format check, typecheck, unit tests, build
bun run fix           # lint fixes and formatting, then verify
bun run build         # builds unpacked extension into dist/
bun run package       # builds reproducible ZIP + .sha256 into release/
bun run test:browser  # verifies the unpacked extension in an isolated Helium profile
```

Load `dist/` with **Load unpacked** at `chrome://extensions` to test the
extension manually.

CI (`.github/workflows/ci.yml`) uses separate PR check jobs with required
checks `Format`, `Lint`, `Typecheck`, `Tests`, and `Build`. Every merge to
`main` publishes a GitHub release ZIP and `.sha256` through
`.github/workflows/release.yml`.

## FINDINGS

Findings live in `docs/findings.md`. Read it before starting and record new
findings there.

## Installed by zrub

This editable section was installed by
[zrub](https://github.com/Zheckan/zrub#readme).

- Agent maintenance manual (updates, reinstallation, the GitHub standard):
  `docs/project-guides/zrub.md`
- When creating or restructuring TypeScript CI, read the CI setup guide and
  confirm whether the user prefers separate check results or lower runner
  usage: https://github.com/Zheckan/zrub/blob/main/resources/typescript-ci-setup/typescript-ci-setup.md
- GitHub repository setup standard (repository settings, the
  `main-protection` branch ruleset, and release-tag protection, with the exact
  `gh api` commands): https://github.com/Zheckan/zrub/blob/main/resources/github-repo-setup-profile/github-repo-setup-profile.md

<!-- zrub:agents-project-guide:end -->
