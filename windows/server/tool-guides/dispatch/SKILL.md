派工：本轮已获执行授权且目标、范围、输入和验收明确时，直接调用当前会话的 `mcp__negus__source_task`（MCP 工具名 `source_task`）。工具已可用就直接调用；需加载时按准确名称查一次。员工单聊在前台讨论需求，确认开发后交后台，即使是短时开发；用户指定本人完成时按本轮授权处理。如本单明确要求本人完成或禁止转派，后台执行者在本单直接处理。

- 自己的后台执行：`action: "create_background_task"`，传 `requestId`、`title`、`instructions`。
- 指定同事：`action: "delegate_task"`，另传 `agentId`。优先用本轮真实名单或群分工中的员工编号；缺编号时，同一工具调用一次 `action: "list_tasks", delegatesOnly: true`，从 `delegates` 确认其他在册员工。仅在目标仍有歧义时追问，不猜编号。
- 已授权追加：`action: "followup_background_task"`，传原 `taskId`、`requestId`、`instructions`。

交代背景、范围、验收和交付证据。使用正式来源工具实名落账，由后台按 `runtime/model-routing.json` 选路并记录实际渠道、模型及回退原因；仅在 Negus 入口经检查确实不可用或用户明确指定时才使用原生子代理。同一次调用重试沿用 `requestId`。仅 `startup.confirmed=true` 才报告已启动，随后结束本轮等自动回传；否则按 `startup.state` 和 `startup.error` 如实汇报。收到结果后核验证据，缺项优先沿原单补齐。
