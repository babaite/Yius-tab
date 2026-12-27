# 贡献指南 / Contributing

## 仓库结构 / Repository layout

- 应用源码和工具放在仓库根目录，让打包脚本始终从同一位置运行。  
  Keep application source and tooling at the repository root so package scripts run from one location.
- 当前文档放在 `docs/`，本机发布文件放在 `artifacts/releases/`。  
  Keep current documentation in `docs/` and local release files in `artifacts/releases/`.
- 旧源码快照、审核报告和第三方参考放在 `archive/`，这些目录不进入 Git。  
  Keep old source snapshots, review reports, and third-party references in `archive/`; these are excluded from Git.
- 不要重命名 `yius-tab` 存储键、同步格式、标记 URL 或现有书签文件夹，除非同时提供并测试迁移。  
  Do not rename `yius-tab` storage keys, sync formats, marker URLs, or existing bookmark folders unless a tested migration is included.

## 架构边界 / Architecture boundaries

- 纯业务规则放在 `core/` 和 `sync/`，浏览器与网络依赖通过参数注入。  
  Keep pure business rules in `core/` and `sync/`; inject browser and network dependencies.
- UI 代码不得绕过现有适配器直接写网络或存储。  
  UI code must not perform direct network or persistence writes outside its adapters.
- 新增遥测或外部请求前，必须先更新 `PRIVACY.md`。  
  Document any new telemetry or external request in `PRIVACY.md` first.
- 持久化标识来自固定常量或内容哈希，绝不使用扩展 ID、安装路径或时间戳。  
  Persistent identity must come from fixed constants or content hashes, never extension IDs, install paths, or timestamps.
- 复用共享 UI 样式与动效，并保持减少动态效果的适配。  
  Reuse shared UI tokens and preserve reduced-motion behavior.

## 必要检查 / Required checks

首次安装依赖：
Install dependencies once:

```sh
pnpm install --frozen-lockfile
```

运行与 CI 相同的检查：
Run the same gates as CI:

```sh
pnpm run typecheck
pnpm run test:unit
pnpm run package
pnpm run test:e2e
pnpm run test:lab
```

E2E 在本机打开有头 Chromium；Linux CI 使用 `xvfb-run`。  
The E2E command opens a headed Chromium window locally; Linux CI runs it under `xvfb-run`.

修改同步状态、冲突、错误文案、固定卡片布局或图标来源加载时，可用 `pnpm run lab` 打开交互场景面板。`pnpm run test:lab` 是无头视觉与交互检查，报告写入被忽略的 `test-results/`。  
Use `pnpm run lab` for the interactive scenario dashboard when changing sync states, conflicts, error copy, fixed card layout, or icon-source loading. `pnpm run test:lab` is the headless visual and interaction gate; its report stays under the ignored `test-results/`.

## 测试规则 / Test rules

- 测试路径与源码对应，例如 `core/bookmarks/folder-identity.js` 对应 `tests/core/bookmarks/folder-identity.test.ts`。  
  Mirror source paths under `tests/`; for example, `core/bookmarks/folder-identity.js` maps to `tests/core/bookmarks/folder-identity.test.ts`.
- `core/` 或 `sync/` 中新增的纯逻辑必须附带针对性测试。  
  Any new pure logic in `core/` or `sync/` must include focused tests in the same change.
- 单元测试不得依赖 `chrome.*`，通过适配器或假对象注入依赖。  
  Unit tests must not require `chrome.*`; pass adapters or fakes into production functions.
- 修复缺陷前，先在对应测试路径加入回归用例。  
  Add a focused regression test before fixing a defect.
- E2E 只覆盖高价值边界：新标签页渲染、设置持久化和书签删除。  
  Keep E2E tests to high-value boundaries: new-tab rendering, settings persistence, and bookmark deletion.
- 不要引入重量级框架或编译期运行时依赖，除非在 PR 中说明体积与必要性。  
  Do not add a heavy framework or compile-time runtime dependency without documenting size and necessity in the pull request.

## 提交请求 / Pull requests

使用 `.github/pull_request_template.md`，关联失败的回归用例，并附上验证命令与结果。  
Use `.github/pull_request_template.md`, link the failing regression case, and include the commands and results used for verification.

发布、打标签和推送到 GitHub 的流程见 [`docs/RELEASING.md`](docs/RELEASING.md)。
See [`docs/RELEASING.md`](docs/RELEASING.md) for the release, tagging, and GitHub push workflow.
