<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img alt="Yiu's tab" src="docs/logo-light.svg" width="240">
  </picture>
</p>

<h3 align="center">安静、轻快的新标签页，由你的书签驱动。<br>A quiet, fast new tab page built on your bookmarks.</h3>

<p align="center">
  <a href="../../releases/latest">下载 / Download</a> ·
  <a href="PRIVACY.md">隐私 / Privacy</a> ·
  <a href="LICENSE">BSD-2-Clause</a>
</p>

![Yiu's tab 深浅色预览 / Light and dark preview](docs/screenshots/preview.png)

## 功能 / Features

- **书签驱动。** 在「其他书签 → Yiu's tab」文件夹里添加网站，网格自动跟随。  
  **Bookmark-driven.** Add sites to the folder; the grid follows.
- **需要时才取图标。** 默认显示彩色首字母；选择网站图标或最佳匹配后才获取，并缓存到本机。  
  **Icons on demand.** Sites start as colored letters; the icon is fetched only when you ask, then cached locally.
- **随手可调。** 拖动排序；Option / Alt 点击图标调整外观；Option / Alt + Shift 点击空白处删除。  
  **Made to fiddle with.** Drag to reorder; Option/Alt-click a tile to edit it; Option/Alt+Shift-click the background to delete a site.
- **可选同步。** 通过 WebDAV 在不同设备间同步。默认关闭，凭据不会离开本机。  
  **Optional sync.** Sync across devices over WebDAV. Off by default; credentials never leave your machine.
- **四种界面语言。** 中文、English、日本語、한국어。  
  **Four UI languages.** Chinese, English, Japanese, and Korean.

## 安装 / Install

需要 Chrome 139 或更高版本。  
Requires Chrome 139 or later.

1. 从 Releases 下载最新 zip 并解压。  
   Download the latest zip from Releases and unzip it.
2. 打开 `chrome://extensions`，开启开发者模式。  
   Open `chrome://extensions` and turn on Developer mode.
3. 点击「加载已解压的扩展程序」，选择解压后的文件夹。  
   Choose “Load unpacked” and select the unzipped folder.
4. 打开新标签页，在「其他书签 → Yiu's tab」文件夹里添加网站。  
   Open a new tab and add sites under Other bookmarks → Yiu's tab.

更新时覆盖原文件夹中的文件并点击重新加载。更换加载目录会生成新的扩展 ID，并丢失现有设置。  
To update, replace the files in the same folder and hit reload. Loading from a new folder creates a new extension ID and loses your settings.

## 隐私 / Privacy

本地优先。只有你主动开启同步后才会上传数据，详见 [PRIVACY.md](PRIVACY.md)。  
Local first. Nothing is uploaded unless you turn on sync. See [PRIVACY.md](PRIVACY.md).

## 反馈 / Feedback

遇到问题或有想法？欢迎提 Issue。  
Found a bug or have an idea? Open an issue.

## 来源 / Credits

基于 [Bliphome](https://github.com/folletto/Bliphome)（Erin Casali）改造并大幅重写。使用 [BSD-2-Clause](LICENSE) 许可证；第三方声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。  
A derivative of Bliphome by Erin Casali, substantially rewritten and extended. Licensed under BSD-2-Clause; third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
