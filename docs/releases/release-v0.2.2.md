# v0.2.2 优惠券权限与 AI 用量

- 后台优惠券列表和领取明细要求营销权限。已登录但缺少权限的员工会进入无权访问页，首次会话同步失败后恢复时也会重新校验权限。商城公开领券中心继续展示可公开领取的优惠券。
- `AI_USER_DAILY_CONSULTATIONS` 和 `AI_DAILY_PROVIDER_CALLS` 默认均为 `0`，表示应用不设每日额度。已有部署显式设了正数时，升级后仍按原值限额，可设为 `0` 解除。供应商账户的限流和计费由供应商处理。
- 独立重排默认超时从 2 秒调至 5 秒。已有部署显式设置了 `RERANKER_TIMEOUT_SECONDS` 时，按实际需要更新该值。
- 前端开发工具链的 `minimatch` 升级至 11.0.10，修复 [CVE-2026-141514](https://github.com/advisories/GHSA-3924-r96c-gp9w)。

业务数据库版本为 6，存储版本为 1。本次没有数据库迁移。已有环境沿用原配置和业务卷，升级前按[部署与恢复指南](../production.md#备份与失败恢复)准备一致性备份。

## 镜像与对应源码

API 与 Web 镜像适用于 Linux/amd64。

- `ghcr.io/wangjinyangx/shopmate-ai-api:v0.2.2`
- `ghcr.io/wangjinyangx/shopmate-ai-web:v0.2.2`

新部署克隆 `v0.2.2` 源码，按[快速部署](../../README.md#快速部署)初始化配置，将 `API_IMAGE` 和 `WEB_IMAGE` 设为上面的版本镜像。镜像摘要、对应源码包和 SHA-256 校验文件见 [GitHub Release](https://github.com/WangJinyangX/ShopMate-AI/releases/tag/v0.2.2)。
