# Yiu's tab

A quiet, fast new tab page built on your bookmarks.

[中文说明](README.zh.md)

Yiu's tab turns a bookmark folder into a clean grid of icon tiles. No accounts, no feeds, no clutter — just the sites you already saved, with crisp icons, drag sorting, and light/dark themes that follow your system.

![Yiu's tab](docs/screenshots/newtab-light.png)

## What it does

- **Your bookmarks, beautifully laid out.** Add sites to the “Yiu's tab” folder in your bookmark manager; the grid stays in step with it.
- **Real icons, only when you ask.** Sites start as colored letters. Choose the site icon or the best match and it's fetched, cached locally, and shown instantly next time.
- **Made to fiddle with.** Drag to reorder. Alt/Option-click a tile to tune its icon, color and size. Alt+Shift-click the background to delete a site.
- **Optional sync.** Bring the same tab to every device over WebDAV. Off by default, and credentials never leave your machine.
- **English, 中文, 日本語, 한국어.**

## Install

Requires Chrome 139 or later.

1. Download the latest zip from [Releases](../../releases/latest).
2. Unzip it, open `chrome://extensions`, and turn on Developer mode.
3. Choose “Load unpacked” and select the unzipped folder.
4. Open a new tab and add sites under Bookmarks → Other bookmarks → Yiu's tab.

To update, replace the files in the same folder and hit reload. Loading from a new folder creates a new extension ID and loses your settings.

## Privacy

Local first. Nothing is uploaded unless you turn on sync. Details in [PRIVACY.md](PRIVACY.md).

## Feedback

Found a bug or have an idea? Open an issue.

## Credits

A derivative of [Bliphome](https://github.com/folletto/Bliphome) by Erin Casali, substantially rewritten and extended. Licensed under [BSD-2-Clause](LICENSE). Third-party notices in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
