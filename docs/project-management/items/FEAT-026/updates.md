# FEAT-026 更新记录

## 2026-12-14 20:15 +08:00 · 质量审查（MCP 实测）

- 状态：implementation_in_progress
- 本次更新：2026-12-14 MCP 实测 project_activity 返回今日 506 条活动（112 会话消息、394 外部活动），activity_list 返回执行步骤，diagnostics_list 只返回 8 条 11-24 旧异常；本轮 403 因项目未匹配记在 @access，项目诊断不可见。
- 用户影响：活动/执行读取可用；授权失败未进入项目诊断，排障可见性不足。
- 证据：work/quality-review-20261214/report.md
