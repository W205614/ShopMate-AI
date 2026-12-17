# 文档导航

第一次运行从[项目 README](../README.md)开始；了解代码组织先读[项目结构与阅读顺序](project-structure.md)。日常配置和维护以本目录的当前说明为入口，历史报告只说明记录时的实现与验收结果。

## 当前使用与维护说明

当前正式版本为 [v0.3.0 智能导购与多仓履约](releases/release-v0.3.0.md)。预构建 API/Web 镜像、许可源码材料和升级入口见[容器分发说明](container-distribution.md)。

近期版本包括 [v0.2.3 Agent 评测与用量](releases/release-v0.2.3.md)、[v0.2.2 优惠券权限与 AI 用量](releases/release-v0.2.2.md)、[v0.2.1 安全更新](releases/release-v0.2.1.md)和 [v0.2.0 多仓履约](releases/release-v0.2.0.md)。更早的功能与维护记录见 [GitHub Releases](https://github.com/WangJinyangX/ShopMate-AI/releases)。

| 文档                                       | 适用问题                                                       |
| ------------------------------------------ | -------------------------------------------------------------- |
| [项目结构与阅读顺序](project-structure.md) | 目录职责、前后端源码入口、脚本用途、部署覆盖配置与本地文件边界 |
| [架构与运行边界](architecture.md)          | 请求数据流、事务与异步处理、身份存储及单机部署取舍             |
| [HTTP 接口总览](api.md)                    | 按调用方定位身份、商城命令、支付、物流与内部监控接口           |
| [多仓库存与履约](warehouses.md)            | 仓库授权、调拨、包裹发货、退货质检和迁移                       |
| [开发与运维](development.md)               | 本地启动、配置、账号维护、按改动范围选择验证命令               |
| [单店生产部署与恢复](production.md)        | Linux 独立生产配置、HTTPS、镜像发布、监控及停机恢复            |
| [生产外部服务接入](integrations.md)        | 支付、退款对账、账号验证、物流、通知、S3、图片和备份接入       |
| [历史单仓经营规则（v4）](commerce-v4.md)   | 单仓库存、营销积分、采购质检及当时的权限与请求恢复规则         |
| [认证说明](authentication.md)              | 账号、会话、接口和认证边界；其中“认证首版验证记录”为历史记录   |
| [AI 客服与知识库](ai-support.md)           | 模型配置、知识上传发布、检索、用户确认操作与失败恢复           |
| [AI 质量验证](ai-quality.md)               | 回归、真实模型对照、RAG 指标、盲审、调用预算与费用汇总         |
| [存储、稳定性与故障处理](reliability.md)   | 存储规则、在线备份、升级迁移、离线恢复与排障                   |
| [运行观测与备份副本](monitoring.md)        | 宿主机监控、告警、维护静默、备份副本及其恢复边界               |
| [商品示意图与素材许可](assets.md)          | 素材来源、许可、署名与替换要求                                 |

## 验收报告与证据

[HTTPS 入口依赖修复与验证](security/production-edge-security.md)记录实际安全版本、构建入口和不使用例外的全级别扫描；[历史 VEX 评估](security/production-edge-vex.md)仅供追溯。报告按性质分放：版本发布、安全维护与定向修复在 `releases/`，分阶段验收、专项负载与交付在 `acceptance/`。下列报告按日期保存配置、负载、故障与验证结果；发布时核对目标提交的 GitHub Actions 和实际镜像。

| 报告                                                                             | 内容                                                             |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| [v0.1.1 物流并发修复（2026-11-09）](releases/release-20261109.md)                | 迟到查询与回调的轨迹合并、隔离回归及源码发布边界                 |
| [v0.1.0 发布前检查（2026-11-07）](releases/release-20261107.md)                  | 许可证、完整目录检查、本机测试与源码发布边界                     |
| [企业交付补全与发布（2026-11-06）](releases/release-20261106.md)                 | 交付优化、验证方法及提交、CI、实际镜像和日常运行状态的核对入口   |
| [单店生产版本地交付（2026-11-06）](acceptance/production-acceptance-20261106.md) | 支付与外部服务、账号隐私、生产部署、本地验证、容量和待实网边界   |
| [重排 402、标准构建与发布核验（2026-10-31）](releases/release-20261031.md)       | 供应商账户诊断、官方镜像源选择、标准无缓存构建与停止状态部署核验 |
| [对账、AI 表达与质量验证（2026-10-31）](acceptance/optimization-20261031.md)     | 独立核对进程、商品比较与针对性追问、独立真实任务评测及实际限制   |
| [校招项目完善与角色验收（2026-10-21）](acceptance/final-acceptance-20261021.md)  | 维护恢复、六角色、AI质量与调用预算、首次失败和定向复测           |
| [各角色实际流程验收（2026-10-20）](acceptance/role-acceptance-20261020.md)       | 顾客和员工角色流程、修复结果及证据边界                           |
| [稳定性加固与专项验收](acceptance/stability-hardening.md)                        | 交易混合负载、备份窗口、资源、供应商故障与恢复证据               |
| [日常默认配置与在线备份验收](acceptance/default-config-acceptance.md)            | 开启请求日志和自动备份后的独立负载与恢复验证                     |
| [单店电商 v4 交付验收](acceptance/reliability-acceptance.md)                     | v4 迁移、故障、并发与交付边界                                    |
| [AI 客服接入验收](acceptance/ai-acceptance.md)                                   | 真实供应商、合成文档格式、确认操作及备份恢复                     |

`qa/` 保存上述报告引用的 JSON、代表截图和专项验收材料；`screenshots/` 保存 README 和历史报告引用的界面图片。清理本地生成文件时保留这两个目录。`archive/visual-inspection.json` 和 `archive/visual-page-audit.json` 对应历史视觉复审，说明见下方归档。

## 历史交付与设计归档

`archive/` 收纳已完成阶段的交付、界面和设计记录，避免与当前操作说明混用。复跑方法以当前配置、脚本和隔离要求为准。

| 归档                                                        | 保留原因                                       |
| ----------------------------------------------------------- | ---------------------------------------------- |
| [首版交付验证](archive/verification.md)                     | 最初构建、设计检查、运行版本与边界             |
| [传统电商功能、接口与验收](archive/traditional-commerce.md) | v1 至 v3 的业务演进、迁移和早期验证            |
| [用户端分类与搜索验证](archive/catalogue.md)                | 分类搜索迭代、只读容器验收及界面依据           |
| [双端逐功能交付记录](archive/incremental-delivery.md)       | 设置、请求恢复、订单、库存、财务等逐项修复记录 |
| [双端联合验收与体验记录](archive/joint-acceptance.md)       | 双端闭环、隔离验收方法与当时限制               |
| [全站界面复审](archive/ui-review.md)                        | 页面复审、截图重建与历史布局测量               |
| [设计记录](archive/design.md)                               | 设计原则、适用边界与历次界面调整               |

[设计方向原始记录](archive/design-direction.json)保存早期设计抽取结果，供回溯使用，不参与应用运行。

协作开发见[贡献说明](../CONTRIBUTING.md)，安全问题使用[私密报告流程](../SECURITY.md)。发布前从[上线核对](production.md#上线核对)逐项记录当前提交的实际结果。
