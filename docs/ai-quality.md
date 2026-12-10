# AI 质量验证

本流程用于版本回归和模型选型。协议回归、真实模型任务结果和质量复核分别保存。

2026-11-12 的中文商品检索与政策摘录修复及定向真实复测边界见 [AI 定向修复](releases/ai-fix-20261112.md)。

## 两套问题

- `contract`：原有 40 条知识、事实、澄清、安全及确认操作契约；无付费 `matrix` 模式进入 CI，真实 `live` 模式保留原有 12 条代表场景。
- `holdout`：独立维护的 18 条任务问题。覆盖商品、澄清、知识、本人订单及多仓配送，验证跨段引用、分包收货、售后确认和订单归属。题目和期望不由协议假服务导入。H13、H15、H16、H17 用于多次运行的关键任务稳定性检查。

两套均经 HTTP、检索、工具、任务与持久化运行。真实模式的对话、Embedding 和重排经过同项目认证代理。一个实验只使用一份持久账本，逐批运行；失败和中断继续占用已预留的额度。每批最多 100 次、20 分钟，全部批次最多 400 次和 10 美元的保守费用预留，可通过 `AI_ACCEPTANCE_MAX_REQUESTS`、`AI_ACCEPTANCE_EXPERIMENT_REQUESTS` 和 `AI_ACCEPTANCE_MAX_MICROS` 下调。网关仅允许费率快照覆盖的 OpenAI 文本对话、Embedding 和硅基流动标准重排。启用真实调用前核对供应商、费率和授权额度。

## 隔离运行

沿用 [既有复跑方法](acceptance/final-acceptance-20261021.md#复跑与交付边界) 创建独立项目、端口、空卷和凭据。禁止日常 18086 入口及日常卷。免费矩阵使用 `compose.quality.yaml`；获准的真实模型使用 `compose.quality-live.yaml`。选择新问题集时，给运行器增加：

```powershell
$env:AI_QUALITY_SUITE = 'holdout'
$env:AI_ACCEPTANCE_REPORT = '.delivery/quality-holdout-initial.json'
node backend/scripts/ai-quality.mjs
```

真实对照使用 `scripts/run-ai-quality-live.ps1`。给同一次实验的所有批次传入同一个 `-EvidenceDirectory`，并使用同一个已验证的镜像标签。每个模型完整跑一次，再用 `-CaseIds H13,H15,H16,H17` 跑两次。每批使用新项目名和空业务卷，并有独立报告。补测使用新的批次名，保留原结果；如果修复影响两侧可比性，在同一最终制品上重跑受影响的对应批次。

```powershell
pwsh -File scripts/run-ai-quality-live.ps1 -Batch luna-full -Model gpt-6-luna -ImageTag acceptance
pwsh -File scripts/run-ai-quality-live.ps1 -Batch luna-repeat-1 -Model gpt-6-luna -ImageTag acceptance -CaseIds H13,H15,H16,H17
```

比较命令读取一个 JSON 清单，`baseline` 和 `candidate` 各为三个报告路径，依次为完整、复跑一、复跑二。运行 `node backend/scripts/ai-eval-report.mjs compare <清单>` 得到 JSON 对照表。用 `blind <清单> <新映射文件>` 生成打散的答卷，评分前保管映射文件，评分后关联报告批次。支付、通知和业务数据使用既有隔离配置。

## 结果与人工复核

JSON 报告保存相关源码及评测脚本 SHA-256、原问题、原答复、引用、断言、耗时、工具和模型调用、降级及持久预算。`answerable` 是预先标注可回答的题数；`resolvedAnswerable` 仅计任务完成、全部断言通过且未降级的题；`falseRefusals` 计这些题中返回 `handoff` 的次数。解决率与误拒答率共用该分母，分母为零返回 `null`。执行失败、格式失败、检索降级、安全拒绝独立列出，不当作正常成功。

同时生成 `.human-review.json`，供人工评审时按事实与引用、切题程度、建议或追问有效性各 0–2 分填写。使用 AI 盲审时单独标明评审来源，保留评分与理由。优先检查推荐是否满足需求、摘录是否遗漏跨段条件，以及本应回答的问题是否被拒绝。

完整任务报告含 8 条独立政策查询，比较真实检索的关键词、融合和重排三个阶段的 Hit@6、MRR@6 及重排耗时。报告按指定费率快照换算为微美元，分别记录任务请求与文档准备、检索探针等额外请求。缺失用量有独立计数，无法完整估价时每成功任务费用为 `null`。固定向量配置下的对话模型比较与检索排序比较各自有独立指标。

日常观察可从已有 API 日志汇总。输出覆盖 Docker 当前保留的日志窗口，并报告未定价请求。

```powershell
docker compose logs --no-log-prefix --since 24h api | node backend/scripts/ai-eval-report.mjs usage
```

评估真实使用效果时，使用经授权、脱敏的独立样本，并与开发回归集分开保存。评测夹具使用合成账号、地址和会话，不含真实凭据。
