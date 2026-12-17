# v0.2.1 镜像与依赖安全更新

- API 运行时和 Web 构建阶段升级到 Node.js 24.22.3。API 使用该版本内置的 SQLite 3.54.1。[Node.js 安全发布说明](https://nodejs.org/en/blog/release/v24.22.3)
- API、Web 和源码构建的 HTTPS 入口要求 Alpine `libcrypto3`、`libssl3` 至少为 3.5.9-r2，覆盖 CVE-2026-124709 和 CVE-2026-107493。Web 运行 Nginx 1.30.8。[Alpine 安全数据](https://secdb.alpinelinux.org/v3.24/main.json)
- HTTPS 入口同时升级 BusyBox、默认 shell 和 TLS 客户端软件包，修复 CVE-2026-140044。[Alpine 安全数据](https://secdb.alpinelinux.org/v3.24/main.json)
- 后端锁定 `fast-xml-parser` 5.12.1 和 `ws` 8.23.1。前端更新开发依赖 `cross-spawn` 7.1.2 和 `minimatch` 11.0.8。[XML 解析公告](https://github.com/advisories/GHSA-7cfw-w2rf-f3jc) · [WebSocket 公告](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) · [cross-spawn 公告](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) · [minimatch 公告](https://github.com/advisories/GHSA-c859-jr93-m5j4)

数据库业务版本为 6，存储版本为 1。已有环境沿用原配置和业务卷，升级步骤见[生产部署与恢复](../production.md#备份与失败恢复)。

## 镜像与对应源码

API 与 Web 镜像支持 Linux/amd64。

- `ghcr.io/wangjinyangx/shopmate-ai-api:v0.2.1`
- `ghcr.io/wangjinyangx/shopmate-ai-web:v0.2.1`

镜像摘要、发布验证记录、对应源码包和 SHA-256 校验文件见 [GitHub Release](https://github.com/WangJinyangX/ShopMate-AI/releases/tag/v0.2.1)。公开拉取和启动命令见[容器分发说明](../container-distribution.md)。
