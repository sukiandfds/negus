# 文档导航与项目记忆

整理时间：2026-09-29 18:31 +08:00；任务 PM-003；核对分支 `codex/publish-current-panel`，基线 `c8c7b66d686fb3a896c4c939fe6dec9bb2d8d8d4`。

这里帮助维护助手按需找到已确认决定、开放问题和历史证据，不增加运行时记忆系统，也不表示产品 Agent 已自动读取这些文件。

## 当前方向与证据

当前正式方向以 [产品定义](negus-knowledge/product/PRODUCT_DEFINITION.md) 为准。判断顺序：本次用户明确确认 > 可定位的用户原话和决定 > 助手摘要；同一事项优先核对较新的表达及实际提交差异。较晚提交可能只是批量归档，不能让未经确认的建议自动覆盖旧决定。

| 来源 | Git 提交日期 / 提交 | 可支持的结论 | 不应推导的结论 |
| --- | --- | --- | --- |
| [9 月 24 日愿景及原话](negus-knowledge/decisions/NEGUS_PRODUCT_VISION_DISCUSSION_2026-09-24.md) | 9 月 24 日 / `0a2d232` | Negus 主工作台、桌面入口、总助理、前台聊天与后台办事、自定义功能及复用 | 固定两名助手、多级分派一定更快、模板默认跨用户收集 |
| [9 月 28 日方向讨论](negus-knowledge/decisions/NEGUS_PRODUCT_DIRECTION_DISCUSSION_2026-09-28.md) | 9 月 28 日 / `c8c7b66` | 延续上述方向；专业咨询、后台委派与需求判断值得继续设计 | 三人公司和主管层级已经定案、Jev 方案已验证 |
| [9 月 25 日模型配置原话](negus-knowledge/decisions/NEGUS_MODEL_CONFIG_DISCUSSION_2026-09-25.md) | 9 月 25 日 / `d356f1d` | 配置、模型和思考强度以输入框显示选择发送；失败不擅自换选择 | 记录中被撤回的恢复逻辑已经获得重新开发授权 |
| [9 月 23 日协作原则](negus-knowledge/product/NEGUS_PRODUCT_TECHNICAL_COLLABORATION_PRINCIPLES.md) | 9 月 23 日 / `4aad91b` | 轻量、高效、复用、互通；产品经理负责体验，助手承担技术工作 | 以测试通过代替真实体验验收 |
| [本次确认与整理](project-management/items/PM-003/item.md) | 当前会话，尚未提交 | 正式方向确认；旧功能重新评估；历史资料转为有来源的记忆；规则精简；换肤逐步退出 | 批量删除历史证据或立即删除换肤代码 |

9 月 28 日记录部分来自前序交接摘要，可信度不等同于完整原话。所有来源保持原样，正文中的“当前”只代表其记录时点。

## 按问题阅读

| 需要回答的问题 | 主来源 | 什么时候再看历史 |
| --- | --- | --- |
| 当前能力对应哪些页面、代码和 MCP 操作 | [产品能力导航](product-map/README.md) | 追溯变更时查关联需求 |
| 产品现在朝哪里发展 | [产品定义](negus-knowledge/product/PRODUCT_DEFINITION.md) | 有方向争议时查上表原话 |
| 用户长期偏好与工作边界 | [用户画像](../USER_PROFILE.md)、[助手规则](../AI_ASSISTANT_WORK_RULES.md) | 需要解释原则时查协作原则及事故 |
| 某功能具体怎样工作 | [功能索引](negus-knowledge/features/FEATURE_STATUS_INDEX.md) → 对应 FEAT 档案 | 需要验证来源或被替代行为时看版本记录 |
| 代码在哪、如何运行 | [项目说明](../PROJECT.md)、[架构索引](architecture/README.md) | 审计、调研只作当时快照 |
| 当前登记工作处于什么状态 | [项目管理索引](project-management/INDEX.md) → item.md | 变化看 updates.md，弯路看 process.md |
| 怎样测试 MCP 和功能 | [MCP 与功能测试方法](operations/MCP功能测试方法.md) | 需要改测试流程或排查异常结果时再看本会话复盘 |
| 怎样避免重复犯错 | [常见错误](negus-knowledge/features/DEVELOPMENT_COMMON_MISTAKES.md) | 按具体问题查事故原文 |

## 仍待设计，不能自动变成待办

- 总助理、系统主管、运营助手、项目经理的职责关系；长期与临时 Agent 的创建条件。
- 专业 Agent 何时直接答、何时后台执行、何时需要多人意见；快速意图判断是否值得额外调用。
- Codex 兼容的最低承诺、已有工作的连续性和安全交接；没有决定放弃兼容，也没有承诺无缝双向同步。
- 默认桌面内容、主动推荐、任务展示、通知频率和自主改进范围。
- 用户行为信息、私聊共享、模板跨用户复用的权限和数据边界。
- 目标客户、收费方式与首个付费场景。

这些开放问题来自 9 月 24/28 日记录。旧文档中的优先级和“下一步”是历史计划，只有重新确认适合当前方向后才进入当前计划。

## 已知冲突与处理方式

| 问题 | 已知事实 | 整理边界 |
| --- | --- | --- |
| 配置恢复逻辑 | 9 月 25 日原话记录要求撤回；当前 `provider-conversation-store.mjs` 又包含 `lastSuccessfulSettings`，后续功能记录有恢复描述 | 保留两侧证据；重新开发前核对授权及预期，不凭提交较新认定用户改变意思 |
| 群聊状态 | FEAT-002 档案为 code_ready_pending_user_review，旧索引为 in_progress | 不擅自选择“已完成”；功能索引明确冲突 |
| 桌面版本 | FEAT-023 页首 v0.3.0，后续记录 v0.4.0 | 版本记录与验收结论分开，不用版本号证明体验通过 |
| 项目管理新条目 | 日期型 BUG/RESEARCH 编号不符合现有读取器的三位数字规则，部分 BUG 无 frontmatter | 保留原文件；不借文档整理改代码、重编号或宣称页面已经显示 |
| 换肤退出 | CI 仍引用 macOS 换肤脚本、版本和测试；`windows/server/` 是 Negus 正式后端 | 先核对依赖，再准备删除清单；不能按平台目录整删 |

## 历史资料怎样利用

| 资料 | 用法 |
| --- | --- |
| [records/](negus-knowledge/records/README.md) | 原话、决策形成过程、验证和事故原文；按需查证，不默认全读 |
| [research/](negus-knowledge/research) | 提取仍适用的事实、方案取舍和未验证问题，保留调研日期；外部能力需重新核实才用于新决策 |
| [planning/](negus-knowledge/planning) | 区分已经确认的交互与未确认设想，桌面 PRD 不等于全部功能已实现 |
| [system-audit/](negus-knowledge/audits/system/README.md)、[架构审计](negus-knowledge/audits/architecture) | 复用问题定位和边界分析，按其代码基线理解；不把旧问题直接判为今天仍存在 |
| [战略与多角色评审](negus-knowledge/strategy/00-调研文档索引与推荐阅读顺序.md) | 保留产品起源、被否定路线、竞品和组织探索；不再作为首次阅读顺序 |
| [换肤项目记录](negus-knowledge/reference/CODEX_DREAM_SKIN_PROJECT_NOTES.md)、[平台说明](platforms.md)、背景提示词 | 历史素材与换肤维护依据，待依赖核对后逐步退出 |
| [资料库索引](../资料库/资料索引.md)、[旧精简报告](negus-knowledge/records/TIDY_UP_PLAN_2026-08-10.md) | 外部素材来源、当时清理边界；旧磁盘统计不是当前统计 |

精简的是日常读取路径和重复正文。用户原话、重要决策原因和真实验证证据保留；相关资料已集中到 `docs/negus-knowledge/`，文件内容不因迁移而重写成新结论。
