# 场景面板 / Scenario Lab

用于同步状态、冲突操作、错误文案、固定卡片尺寸和图标来源加载的交互式浏览器面板。  
Interactive browser harness for synchronization states, conflict actions, error copy, fixed card sizing, and icon-source loading.

```sh
pnpm run lab
```

打开终端输出的本地地址，在页面中选择场景、语言、主题和视口。  
Open the printed local URL and choose a scenario, language, theme, and viewport.

无头运行全部场景：  
Run every scenario headlessly:

```sh
pnpm run test:lab
```

截图和 `report.json` 写入 `test-results/scenario-lab/`。面板导入正式 CSS 与共享状态渲染模块，不连接真实书签或真实网盘。  
Screenshots and `report.json` are written to `test-results/scenario-lab/`. The harness imports production CSS and shared state-rendering modules; it does not connect to real bookmarks or a real drive.
