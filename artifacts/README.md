# 本地构建产物 / Local build artifacts

`releases/` 按版本保存历史 ZIP、CRX 和 SHA-256 文件；仓库根目录的 `dist/` 是当前本地构建输出。  
`releases/` stores historical ZIP, CRX, and SHA-256 files by version. `dist/` at the repository root is the current local build output.

发布二进制不进入 Git，签名密钥必须保存在仓库之外。  
Release binaries are excluded from Git, and signing keys must stay outside the repository.
