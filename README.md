[中文](README.md) | [English](README.en.md)

# Yiu's tab

简洁的 Chrome 新标签页扩展。通过浏览器书签管理网站，支持高清图标、拖动排序、外观调整与 WebDAV 同步。

![Yiu's tab 新标签页：真实图标、向下滚动时的顶部渐变模糊](docs/screenshots/newtab-light.png)

![Yiu's tab 深色模式：向下滚动时的顶部渐变模糊](docs/screenshots/newtab-dark.png)

## 功能

- 自适应书签网格、自动深浅主题、共享 UI 组件与动效。
- 网格使用窗口化渲染，仅保留视口和预加载范围内的图标节点；500 条书签下 DOM 仍保持在视口量级。
- 未配置网站默认显示彩色首字母，不主动请求图标；用户选择“网站图标”或“质量最佳”时才获取，并按矢量优先、实际分辨率排序候选。也可选择第三方来源、Apple App Store 匹配或本地图片。
- 图标请求使用 2.5 秒独立超时与 hit / miss / unknown 三态缓存：断网时立即显示字母占位，恢复网络后自动重新尝试，不会把暂时失败缓存成永久缺失。
- 已缓存图标在新标签页和刷新后直接呈现，不重复播放加载淡入；单个次要候选源超时也不会导致整组图标反复重拉。
- 只要某个图标保存过设置就会永久锁定，即使仍选择“质量最佳”和默认缩放，也不会再后台请求或替换；只有从未保存过设置的自动图标会继续择优并播放切换动画。
- Option / Alt 点击网站图标调整外观；Option / Alt 点击空白区域打开扩展设置。首次安装的空白页面会显示打开设置、编辑图标和切换删除模式三项快捷键指引。
- 图标候选只在本机预览；只有点击图标设置中的“保存”后，图标记录才会参与云同步。
- Option / Alt + Shift 点击网格空白处进入删除提示模式，图标会抖动；点击左上角圆点或按 Option / Alt 点击图标可删除单个网站。按 Escape 退出，不提供多选或批量删除按钮。
- 完整配置导入、导出与可选 WebDAV 自动同步，包含书签、图标与外观设置。
- 设置页显示同步状态、上次成功时间、冲突数量和手动同步入口，并提供连接测试与往返延迟。
- 中文、英语、日语、韩语界面，扩展元数据另含繁体中文。

## 安装

需要 Chrome 139 或更高版本（Manifest V3）。

1. 下载并解压源码或扩展安装包。
2. 打开 `chrome://extensions`，开启开发者模式。
3. 点击“加载已解压的扩展程序”，选择包含 `manifest.json` 的目录。
4. 打开新标签页，在书签管理器的“其他书签 → Yiu's tab”文件夹中添加网站。

文件夹可以移动或改名，请保留其中用于识别的 ID 书签。更新已加载的扩展时，覆盖原目录中的文件并点击扩展的重新加载按钮，避免因更换加载目录产生新的扩展 ID。

## 数据与同步

WebDAV 默认关闭，服务器地址和凭据默认为空。在扩展设置中填写服务商提供的服务器地址、账号及应用密码后启用。账号与应用密码仅按用户选择保存在本机，使用 AES-GCM 加密，加密密钥与密文分开保存，不写入配置备份、同步日志或云端配置。安装时只包含 Google 图标、Favicon.im 和 App Store 的固定主机权限；其他网站与自定义 WebDAV 会在使用时按需请求访问权限。

同步使用带稳定实体 ID 的变更记录和 ETag 条件写入。同一基线的不同字段会合并，同字段并发修改会保留双方副本到 `_sync-conflicts/` 并等待手动处理；删除使用保留至少 90 天的 tombstone。WebDAV 连接兼容坚果云、Nextcloud/ownCloud、Koofr、Synology、InfiniCLOUD 等常见实现，并支持相对或绝对 `href`、额外目录条目及 `PROPFIND` 未返回 ETag 时通过 `HEAD`/`GET` 回退。第三方图标接口只在选择对应来源时请求。网站与图片访问、权限和数据处理见 [PRIVACY.md](PRIVACY.md)。

## 代码结构

`core/` 与 `sync/` 保存可测试的业务逻辑，`newtab/`、`options/` 和 `ui/` 保存界面实现，`tests/` 保存对应的自动化测试。

## 仓库结构

仓库根目录就是 `Yiu's tab` 项目源码，可直接执行构建和测试命令。

| 路径 | 用途 | Git |
|---|---|---|
| `core/`、`newtab/`、`options/`、`sync/`、`ui/` | 扩展运行时代码 | 跟踪 |
| `tests/`、`tools/` | 自动化测试、打包与维护脚本 | 跟踪 |
| `docs/` | 当前版本截图和说明资源 | 跟踪 |
| `dist/` | 本机构建结果 | 忽略 |
| `artifacts/releases/` | 历史 ZIP、CRX 和校验值 | 本机保留 |
| `archive/history/` | 旧源码、审核报告和 UI 记录 | 本机保留 |
| `archive/reference/` | 第三方参考快照 | 本机保留 |

`archive/` 与 `artifacts/` 中的大文件、审核材料和第三方快照不进入 Git，但会持续保存在项目目录中。同步格式、存储键和书签标记中的 `yius-tab` 标识用于兼容已有数据和云端配置，不随显示名称修改。

生成扩展安装包：

```sh
python3 tools/package.py
```

构建结果位于 `dist/Yius-tab-1.07B.zip`，同时生成可直接加载的 `dist/extension/`。打包本身不需要 JavaScript 构建依赖。

## 测试

测试工具仅用于开发，不会进入扩展包。安装依赖后运行：

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run test:unit
pnpm run package
pnpm run test:e2e
pnpm run test:lab
```

单元测试使用 Vitest，覆盖 `core/bookmarks/`、`core/icons/`、`core/config/`、`core/net/`、`core/sync/`、存储异常和窗口化布局计算。E2E 使用有头 Playwright Chromium 加载 `dist/extension/`，验证 500 条书签的虚拟 DOM、设置持久化和单网站删除。完整贡献要求见 [CONTRIBUTING.md](CONTRIBUTING.md)。

场景模拟台可快速查看同步状态、冲突按钮、错误文案、固定卡片尺寸和图标加载/候选状态，不需要连接真实网盘：

```sh
pnpm run lab
```

`pnpm run test:lab` 会在无头 Chromium 中运行全部场景，并将截图和报告写入 `test-results/scenario-lab/`。

## 来源与致谢

**本项目基于 [Bliphome](https://github.com/folletto/Bliphome)（Erin Casali）改造。** 保留了“以浏览器书签驱动简洁新标签页”的产品基础；当前页面、图标处理、共享 UI、设置及同步架构已大幅重写或扩展。它是 Bliphome 的衍生项目，并非原项目的官方版本。

通知使用本地打包的 [simple-liquid-glass](https://github.com/lucaperullo/simple-liquid-glass) 组件。第三方来源和许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

本项目使用 [BSD-2-Clause](LICENSE) 许可证；第三方声明及许可证仍然适用。
