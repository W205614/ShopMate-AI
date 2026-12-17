# v0.1.3 AI 循环收敛与镜像启动

日期：2026-11-09，时区 Asia/Shanghai。维持单店、单 API、SQLite 架构；本版本将 AI 重复搜索与最终回答的修复纳入 API/Web 容器分发，同步 README 的免编译启动入口。没有新增依赖或数据库迁移。

## AI 查询与最终回答

原控制器四次请求均允许继续调用工具，模型重复同一商品搜索时可能耗尽预算而没有最终回答。现在同一轮成功的相同参数商品搜索（含空结果）复用已返回的数据，重复出现后下一次请求进入最终回答阶段；不同参数和失败查询不复用。第四次模型请求也保留用于最终回答，设置标准 `tool_choice: none` 并保持 JSON 模式。

提示要求已有事实足够时结束查询，空结果转人工。最终回答仍须通过结构、证据和权限校验，商品及订单事实读取当前业务状态；业务变更继续通过顾客确认的提案执行。原四次调用、八次工具及总期限上限不变，没有增加模型重试或预设兜底回答。

## 验证证据与范围

修复提交 `2f6658df9faad61c74834c7beaf77299cd2af565` 上，旧实现新增三项回归失败，修复后六个相关文件 58/58 及后端类型检查通过。其 [CI 42625054014](https://github.com/WangJinyangX/ShopMate-AI/actions/runs/42625054014) 最终成功：后端 413、前端 57、主浏览器 134，隔离 HTTPS、容器交易、运营、恢复角色及合成 AI 验收通过。对应源码材料首次遇到 GitHub HTTP 429，仅重跑该作业后成功。

同一修复的代表性真实模型验收使用隔离内存库和合成账号，实际 3/4 次授权请求、4,210 tokens：商品搜索→商品详情→最终 grounded 回答完成，包含商品、规格、价格和可售库存，没有重复相同搜索或业务提案。空结果、重复查询和第四次收敛由本地回归覆盖，未补做真实空结果全流程；该单场景不代表所有模型质量验收。没有真实支付、通知或日常业务数据写入。

本次发布准备只同步版本与说明，AI 源码保持上述修复不变，复用其真实调用证据，不追加付费请求。最终发布提交、完整 CI、实际镜像摘要及获取/本机升级结果以 Release 和本机交付记录为准，本说明不提前代表发布或验收成功。

## Packages 启动与升级

[README](../../README.md#快速部署) 提供克隆、复制 `.env.example`、设置管理员密码及两个镜像变量、拉取、`up --no-build --wait` 的完整步骤。镜像为公开 Linux/amd64 API/Web Packages，无需 GitHub 登录、本机 Node.js/npm 或自行编译。首次启动的备份目录权限和已有数据升级要求沿用原说明；源码构建另列入口。

目标为正式 [v0.1.3 Release](https://github.com/WangJinyangX/ShopMate-AI/releases/tag/v0.1.3)、[API Package](https://github.com/users/WangJinyangX/packages/container/package/shopmate-ai-api) 和 [Web Package](https://github.com/users/WangJinyangX/packages/container/package/shopmate-ai-web)。通过最终 CI 验收的同一镜像直接推广，随 Release 提供对应源码与摘要材料，详见[容器分发](../container-distribution.md)。

本机升级保留原数据、配置、账号和恢复资料，自动备份策略维持原状，原先停止的容器验收后恢复停止。真实商户渠道、公网生产部署和容量验收仍沿用既有边界；本次不操作生产环境。
