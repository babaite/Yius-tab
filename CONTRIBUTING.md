# Contributing

## Repository layout

- Keep application source and tooling at the repository root so package scripts run from one predictable location.
- Keep current documentation in `docs/`; keep local-only release files in `artifacts/releases/`.
- Keep old source snapshots, review reports, and third-party references in `archive/`. These directories are intentionally excluded from Git.
- Do not rename compatibility identifiers such as `yius-tab` storage keys, sync formats, marker URLs, or existing bookmark folders unless a migration is included and tested.

## Architecture boundaries

- Keep pure business rules in `core/` and `sync/`; inject browser and network dependencies.
- UI code must not perform direct network or persistence writes outside its existing adapters.
- Do not add telemetry or external requests without documenting the data flow in `PRIVACY.md`.
- Persistent data identity must come from fixed constants or content hashes, never extension IDs, install paths, or timestamps.
- Reuse shared UI tokens and preserve reduced-motion behavior.

## Required checks

Install dependencies once:

```sh
pnpm install --frozen-lockfile
```

Run the same gates as CI:

```sh
pnpm run typecheck
pnpm run test:unit
pnpm run package
pnpm run test:e2e
pnpm run test:lab
```

The E2E command opens a headed Chromium window locally. On Linux CI it runs under `xvfb-run`.

Use `pnpm run lab` for the interactive scenario dashboard when changing sync states, conflicts, error copy, fixed card layout, or icon-source loading. `pnpm run test:lab` is the headless visual and interaction gate; its screenshots and report stay under ignored `test-results/`.

## Test rules

- Mirror source paths under `tests/`: for example, `core/bookmarks/folder-identity.js` maps to `tests/core/bookmarks/folder-identity.test.ts`.
- Any new pure logic in `core/` or `sync/` must include focused tests in the same change.
- Core and sync unit tests must not require `chrome.*`; pass adapters or fakes into production functions.
- Add a focused regression test under the matching `tests/` path before fixing a defect.
- E2E tests are limited to high-value extension boundaries: new-tab rendering, settings persistence, and bookmark deletion.
- Do not introduce a heavy framework or compile-time runtime dependency without documenting size and necessity in the pull request.

## Pull requests

Use `.github/pull_request_template.md`, link the failing regression case, and include the commands and results used for verification.
