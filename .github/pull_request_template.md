## 概要 / Summary

<!-- 改了什么、保护了哪个 P0/P1 行为？ / What changed and which P0/P1 behavior is protected? -->

## 失败场景 / Failure case

<!-- 关联修复前新增的回归用例。 / Link or quote the regression case added before the fix. -->

## 验证 / Verification

- [ ] `pnpm run typecheck`
- [ ] `pnpm run test:unit`
- [ ] `pnpm run package`
- [ ] 涉及 UI、扩展 API、Service Worker 或打包时运行 `pnpm run test:e2e` / `pnpm run test:e2e` when UI, extension APIs, service worker, or packaging changed

## 架构检查 / Architecture checklist

- [ ] 纯 `core/`、`sync/` 逻辑有对应测试，且不直接依赖 `chrome.*` / Pure core/sync logic has mirrored tests and no direct `chrome.*` dependency
- [ ] 保持本地优先；同步失败不阻塞本地使用 / Local-first behavior is preserved; sync failures do not block local use
- [ ] 凭据不进入云端配置和备份 / Credentials stay outside cloud configuration and backups
- [ ] 未新增遥测或未记录的外部端点 / No telemetry or undocumented external endpoint was added
- [ ] 未引入重量级框架或编译期运行时依赖 / No heavy framework or compile-time runtime dependency was introduced
- [ ] UI 改动复用共享样式令牌、状态和减少动效适配 / UI changes reuse shared tokens, states, and reduced-motion behavior
- [ ] 持久化标识与环境无关 / Persistent identity is environment-independent
