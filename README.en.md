[中文](README.md) | [English](README.en.md)

# Yiu's tab

A minimal Chrome new-tab extension with a responsive bookmark grid, high-resolution icons, drag sorting, appearance controls, and optional WebDAV sync.

![Yiu's tab new-tab page with real artwork and the top gradient blur while scrolling](docs/screenshots/newtab-light.png)

![Yiu's tab dark mode with the top gradient blur while scrolling](docs/screenshots/newtab-dark.png)

## Features

- Responsive bookmark grid, automatic light/dark themes, shared UI components, and motion effects.
- Windowed grid rendering keeps icon nodes limited to the viewport plus overscan; 500 bookmarks remain at viewport-scale DOM cost.
- Unconfigured websites show a colored initial and make no icon request. Artwork is fetched only after selecting Website icon or Best quality, with vector and actual resolution used for ranking. Third-party sources, Apple App Store matches, and local images remain optional.
- Icon requests use independent 2.5 second timeouts and `hit` / `miss` / `unknown` outcomes. Offline loads immediately show a letter placeholder and are retried after connectivity returns instead of being persisted as permanently missing.
- Cached icons render immediately on new tabs and reloads without replaying their entry animation; an unknown secondary source no longer causes the whole icon record to be fetched repeatedly.
- An icon is pinned permanently as soon as any settings are saved for it, even if it still uses automatic selection and the default scale. Only bookmarks with no saved settings entry continue to choose the best automatic candidate and animate when it changes.
- Option-click or Alt-click a site icon to adjust its appearance. Option-click or Alt-click empty space to open extension settings. The first-run empty state shows the platform-specific shortcuts for opening settings, editing an icon, and toggling delete mode.
- Icon candidates are previewed locally. An icon record joins cloud sync only after Save is clicked in icon settings and the change is confirmed.
- Option/Alt + Shift-click empty grid space to enter delete-feedback mode. Icons shake, and the top-left button or Option/Alt-click deletes one bookmark at a time. Press Escape to exit; multi-selection and a batch-delete button are not provided.
- Import and export complete configuration, with optional WebDAV automatic sync for bookmarks, artwork, and appearance settings.
- Settings show sync status, last success time, conflict count, a manual sync action, a connection test, and round-trip latency.
- Chinese, English, Japanese, and Korean interfaces; extension metadata also includes Traditional Chinese.

## Installation

Requires Chrome 139 or later (Manifest V3).

1. Download and extract the source or extension package.
2. Open `chrome://extensions` and enable Developer mode.
3. Choose **Load unpacked** and select the directory containing `manifest.json`.
4. Open a new tab and add websites to the “Other bookmarks → Yiu's tab” folder in the bookmark manager.

The folder can be moved or renamed, but keep the ID bookmark used for identification. To update a loaded extension, overwrite the files in the same directory and click the extension's reload button. Loading a different directory can produce a new extension ID.

## Data and sync

WebDAV is disabled by default, and the server and credential fields start empty. Enter the server URL, account, and app password provided by your service, then enable it in extension settings. Remembered credentials are encrypted locally with AES-GCM using a separate non-extractable key; they are excluded from backups, sync logs, and synchronized configuration. Installation only includes fixed host access for Google artwork, Favicon.im, and the App Store; other sites and custom WebDAV endpoints request access when used.

Sync uses stable entity IDs, an append-only change log, and conditional ETag writes. Changes from the same baseline merge when fields do not overlap; overlapping edits are preserved under `_sync-conflicts/` for manual resolution. Deletes use tombstones retained for at least 90 days. WebDAV compatibility covers common implementations including Jianguoyun, Nextcloud/ownCloud, Koofr, Synology, and InfiniCLOUD, including relative or absolute `href` values, extra directory entries, and `HEAD`/`GET` ETag fallback when `PROPFIND` omits the tag. Third-party artwork APIs are requested only when the corresponding source is selected. See [PRIVACY.md](PRIVACY.md) for website access, image requests, permissions, and data handling.

## Source layout

`core/` and `sync/` contain testable business logic, `newtab/`, `options/`, and `ui/` contain the interface implementation, and `tests/` mirrors the automated checks.

## Repository layout

The repository root is the complete `Yiu's tab` source tree and can run builds and tests directly.

| Path | Purpose | Git |
|---|---|---|
| `core/`, `newtab/`, `options/`, `sync/`, `ui/` | Extension runtime source | Tracked |
| `tests/`, `tools/` | Automated tests, packaging, and maintenance tools | Tracked |
| `docs/` | Current screenshots and documentation assets | Tracked |
| `dist/` | Local build output | Ignored |
| `artifacts/releases/` | Historical ZIPs, CRXs, and checksums | Local only |
| `archive/history/` | Source snapshots, review reports, and UI records | Local only |
| `archive/reference/` | Third-party reference snapshots | Local only |

Large binary releases, review material, and third-party snapshots under `archive/` and `artifacts/` remain available locally but are excluded from Git. The `yius-tab` identifiers used by sync formats, storage keys, and bookmark markers remain unchanged for compatibility with existing data and cloud configurations.

Build the extension package:

```sh
python3 tools/package.py
```

The package is written to `dist/Yius-tab-1.07B.zip`, and an immediately loadable `dist/extension/` directory is generated alongside it. Packaging itself requires no JavaScript build dependencies.

## Tests

Test tooling is development-only and is excluded from the extension package:

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run test:unit
pnpm run package
pnpm run test:e2e
pnpm run test:lab
```

Vitest unit tests cover pure logic in `core/bookmarks/`, `core/icons/`, `core/config/`, `core/net/`, `core/sync/`, storage failures, and virtual-grid layout. Headed Playwright Chromium E2E tests load `dist/extension/` and verify viewport-bounded rendering with 500 bookmarks, settings persistence, and single-bookmark deletion. See [CONTRIBUTING.md](CONTRIBUTING.md) for the complete contribution requirements.

The interactive Scenario Lab previews sync states, conflict actions, error copy, fixed card sizing, and icon loading/results without a real drive:

```sh
pnpm run lab
```

`pnpm run test:lab` runs every scenario in headless Chromium and writes screenshots plus a report to `test-results/scenario-lab/`.

## Origin and acknowledgements

**Based on [Bliphome](https://github.com/folletto/Bliphome) by Erin Casali.** Yiu's tab retains its bookmark-driven new-tab foundation, while substantially rewriting and extending the interface, icon pipeline, settings, and synchronization architecture. This is an independent derivative, not an official Bliphome release.

Notifications use the locally bundled [simple-liquid-glass](https://github.com/lucaperullo/simple-liquid-glass) component. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for third-party sources and licenses.

This project is licensed under [BSD-2-Clause](LICENSE); third-party notices and licenses remain applicable.
