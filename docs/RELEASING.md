# 发布与推送 / Releasing and pushing

本文说明 Yiu's tab 的版本发布、GitHub Release 和推送流程。发布使用仓库所有者 `babaite` 的 GitHub 身份。
This document covers version releases, GitHub Releases, and pushing for Yiu's tab. Releases use the repository owner’s `babaite` GitHub identity.

## 发布前 / Before release

• 更新 `manifest.json` 的 `version`（数字版本）和 `version_name`（展示版本），并同步 `package.json` 的 `version`。
  Update `version` and `version_name` in `manifest.json`, and match `version` in `package.json`.

• 更新 `.github/workflows/release.yml`：为新的 `v*` 标签增加 case，写明版本标题、ZIP 文件名和中英双语说明。说明先中文后英文，列表符号使用 `•`，不使用 `-`。
  Add a case for the new `v*` tag in `.github/workflows/release.yml` with the release title, ZIP filename, and bilingual notes. Put Chinese before English and use `•` bullets rather than `-`.

• 运行发布前检查：`pnpm run typecheck`、`pnpm run test:unit`、`pnpm run test:e2e`、`pnpm run test:lab`。
  Run the pre-release checks: `pnpm run typecheck`, `pnpm run test:unit`, `pnpm run test:e2e`, and `pnpm run test:lab`.

• 运行 `python3 -B tools/package.py`，确认 `dist/Yius-tab-<版本>.zip` 的 manifest 版本、修复代码和附件内容正确。
  Run `python3 -B tools/package.py` and verify the manifest version, fix, and contents of `dist/Yius-tab-<version>.zip`.

• 确认暂存内容不包含 `dist/`、`archive/`、`HANDOFF_*.md`、同步诊断 JSON、凭据或本机绝对路径。
  Make sure staged files exclude `dist/`, `archive/`, `HANDOFF_*.md`, sync diagnostics JSON, credentials, and local absolute paths.

## 文案审查 / Copy review

• 提交信息、标签、Release 标题和 Release 正文先发给维护者审查；获得明确确认后才能提交和推送。
  Send the commit message, tag, Release title, and Release body to the maintainer for review. Do not commit or push until they explicitly approve.

• 发布文案与现有版本保持一致：提交信息为 `release: Yius-tab <版本>`，注解标签为 `v<版本>`，Release 标题为 `Yius-tab <版本>`，附件为 `Yius-tab-<版本>.zip`。
  Match the wording used by existing releases: commit `release: Yius-tab <version>`, annotated tag `v<version>`, Release title `Yius-tab <version>`, and asset `Yius-tab-<version>.zip`.

## 提交与标签 / Commit and tag

确认 GitHub CLI 当前登录的是 `babaite`，并确认 Git 提交作者：
Confirm the GitHub CLI is signed in as `babaite`, and confirm the Git commit author:

```sh
gh auth status
git config user.name babaite
git config user.email babaite@users.noreply.github.com
```

审查通过后提交并创建注解标签：
After approval, commit and create the annotated tag:

```sh
git add <已审查的文件>
git commit -m "release: Yius-tab 1.07D"
git tag -a v1.07D -m "Yius-tab 1.07D"
```

## 推送 / Push

先推送 `main`，再推送标签。标签会触发 `.github/workflows/release.yml`，在工作流中重新打包并创建或更新对应的 GitHub Release。
Push `main` first, then the tag. The tag triggers `.github/workflows/release.yml`, which repackages and creates or updates the matching GitHub Release.

```sh
git push origin main
git push origin v1.07D
```

不要强制推送，也不要移动或覆盖已发布的标签。
Do not force-push or move or overwrite a published tag.

## 验证 / Verify

等待 Release 工作流完成，然后检查 Release 正文和唯一附件：
Wait for the Release workflow to finish, then check the Release body and its only asset:

```sh
gh run list --workflow Release --limit 5
gh release view v1.07D --repo babaite/Yius-tab
```

Release 正文必须保持中文在前、英文在后，并避免 GitHub 自动追加的 `Full Changelog`。
The Release body must keep Chinese before English and avoid GitHub’s automatic `Full Changelog`.
