# v0.2.3 Agent 评测与用量

- AI 回归保留 40 条协议契约，18 条任务题增加多仓配送、分包、售后确认、订单归属和跨段政策引用。政策探针分别记录关键词、融合和重排的排序效果。
- 隔离模型对照支持 GPT-6 Luna 与 GPT-6 Sol。认证网关在发出请求前预留次数和费用，账本在批次间持久化。评测继续使用合成数据。
- API 日志记录供应商用量与耗时。汇总命令报告模型用量、估算费用和未知用量覆盖率。
- 客服支持识别“广东省收货”一类配送范围表述。加购信息不足时，只显示待补充字段，避免保留未经核验的标识。业务与存储版本仍为 6 和 1，无数据库迁移。
- 自建生产 HTTPS 入口的 Go 编译器及 `golang.org/x/net` 更新至安全版本。见 [入口安全维护](../security/production-edge-security.md)。

## 评测与验收

2026-12-10 在隔离容器中使用合成业务数据、真实对话模型、Embedding 和重排服务。两款模型各跑相同的 18 道完整任务，4 道关键题各追加两次复跑。

| 指标                 | GPT-6 Luna | GPT-6 Sol |
| -------------------- | ---------: | --------: |
| 完整任务通过         |      18/18 |     18/18 |
| 可回答任务无降级解决 |      12/12 |     12/12 |
| 关键题三次全过       |        4/4 |       3/4 |
| 完整任务组 P95       |  24.317 秒 | 12.309 秒 |
| 每成功任务估算费用   |  $0.000311 | $0.006005 |

8 条 RAG 探针在关键词、融合和重排三个阶段的 Hit@6、MRR@6 均为 1。Sol 在一次售后复跑中重复询问已给出的明细和数量。样本上的稳定性和费用支持日常部署继续使用 Luna。对照使用发布前的 CI 制品；发布提交修复源码附件获取后，核对运行文件一致，并用最终 API 镜像复测 Luna 加购澄清和 Sol 实时规格价格查询，两题均通过。复跑、费用口径与 CI 合成测试见 [AI 质量验证](../ai-quality.md)和[最终应用验证](https://github.com/WangJinyangX/ShopMate-AI/actions/runs/48525056671)。

## 镜像与对应源码

两张 Linux/amd64 镜像可匿名拉取。部署时可把以下内容写入 `.env` 固定制品。

```dotenv
API_IMAGE=ghcr.io/wangjinyangx/shopmate-ai-api:v0.2.3@sha256:881ee0fa6681a6a4f66d5fcd7ceb801b3ba9f38e226357d23bbdaa3779b04388
WEB_IMAGE=ghcr.io/wangjinyangx/shopmate-ai-web:v0.2.3@sha256:995f6fcff9bbd3bce4c5c166cce03aeef6268fd0574f25d4470d2c8697ed6bf8
```

发布源码为 `a4c6fb7016c22286bf5bff3cec8299b03b4b795a`，标签为 `v0.2.3`。对应源码归档和校验文件见 [GitHub Release](https://github.com/WangJinyangX/ShopMate-AI/releases/tag/v0.2.3)。初始化、启动和升级前恢复准备见[快速部署](../../README.md#快速部署)和[生产部署指南](../production.md#备份与失败恢复)。
