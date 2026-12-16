# MCP 覆盖复核

2026-12-16 更新：员工修改权限确认已按 12 月 15 日有效决定退役，当前入口以生成的 [MCP 对照表](mcp-map.tsv) 为准。下方保留历史快照统计，已移除失效链接。

## 2026-12-15 代码分组结果

按[分组定义](../../windows/server/external-assistant/mcp-groups/)统计，162 个旧工具转为 25 个分组工具下的 162 个动作。另有 25 个工具保持独立，包括 19 个 Dot/群聊工具、4 个项目入口（`project_list`、`project_draft_create`、`project_pin`、`public_source_read`）、`request_secret_input` 和 `image_border`。代码中的工具总数为 50 个，排除 Dot、群聊和插件后，核心活跃工具数从 167 个降至 30 个。

当前运行服务未重启，`tools/list` 仍为 187 个工具。下方快照和统计保留为改前运行态证据。下一次发布并重启服务后，需重新记录实际 `tools/list`，与[新入口对照表](mcp-map.tsv)核对。

## 2026-12-14 改前运行态快照

2026-12-14 依据[本机 MCP tools/list 快照](../../work/product-capability-map-20261214/mcp-registry-20261214.json)与 [6 个领域目录](catalog/)的 139 项能力双向核对。快照采自 `runtime/local-mcp/62965.sock`，时间为 15:27:53 UTC。[原审查清单](../../work/quality-audit-20261214/MCP操作清单.tsv)的 137 项按操作计，工具统计按名称去重。

- 运行态 187 个工具，174 个已映射到至少一项能力，13 个未映射，全部暂缓。其中 Dot 2 个，群聊 11 个。
- 目录声明的 174 个工具全部在快照中，快照外引用 0 个。未解析的 `related` 目标 0 个。
- 本次只核对登记关系，未新增、修改、合并或删除 MCP 工具。映射数量不代表动作覆盖或网页与 MCP 共用业务验收通过。

## 暂缓项

| 工具 | 分类 |
| --- | --- |
| `dot_follow` | Dot 暂缓 |
| `dot_ongoing_control` | Dot 暂缓 |
| `publish_group_notice` | 群聊 暂缓 |
| `room_create` | 群聊 暂缓 |
| `room_forward` | 群聊 暂缓 |
| `room_interrupt` | 群聊 暂缓 |
| `room_message_edit` | 群聊 暂缓 |
| `room_model_set` | 群聊 暂缓 |
| `room_notice` | 群聊 暂缓 |
| `room_presence` | 群聊 暂缓 |
| `room_share` | 群聊 暂缓 |
| `room_share_targets` | 群聊 暂缓 |
| `room_update` | 群聊 暂缓 |

## 未登记 MCP 的能力

4 项业务操作缺 MCP，另有 3 项纯展示和 1 项设备本地行为。点击编号查看具体差异。

| 能力 | 操作 | 类型 |
| --- | --- | --- |
| [CAP-MEDIA-009](pages/MEDIA.md#cap-media-009) | 打开消息正文引用的项目文件 | 业务操作 |
| [CAP-SYS-007](pages/SYS.md#cap-sys-007) | 记录功能使用和操作结果 | 业务操作 |
| [CAP-SYS-017](pages/SYS.md#cap-sys-017) | 本人批准、驳回或确认已完成 | 业务操作 |
| [CAP-TASK-021](pages/TASK.md#cap-task-021) | 批准或拒绝成长提案 | 业务操作 |
| [CAP-MEDIA-007](pages/MEDIA.md#cap-media-007) | 阅读 Markdown、表格和折叠代码块 | 纯展示 |
| [CAP-MEDIA-008](pages/MEDIA.md#cap-media-008) | 播放消息中的音频和视频 | 纯展示 |
| [CAP-PROJ-002](pages/PROJ.md#cap-proj-002) | 切换项目管理和进度的查看范围 | 纯展示 |
| [CAP-MEDIA-002](pages/MEDIA.md#cap-media-002) | 移除草稿附件、取消上传和选择附带原图 | 设备本地行为 |

## 已映射工具

全部 174 个工具按关联能力数分列。动作和网页入口见 [MCP 对照表](mcp-map.tsv)。

### 多项能力共用的 22 个工具

以下仅供复核重叠。业务、数据相同且动作相近时才考虑合并。

| 工具 | 关联能力 |
| --- | --- |
| `approval_list` | [CAP-CFG-008](pages/CFG.md#cap-cfg-008)、[CAP-CFG-009](pages/CFG.md#cap-cfg-009)、[CAP-CFG-014](pages/CFG.md#cap-cfg-014)、[CAP-CFG-017](pages/CFG.md#cap-cfg-017)、[CAP-CFG-018](pages/CFG.md#cap-cfg-018)、[CAP-SYS-015](pages/SYS.md#cap-sys-015) |
| `approval_request` | [CAP-CFG-009](pages/CFG.md#cap-cfg-009)、[CAP-SYS-016](pages/SYS.md#cap-sys-016) |
| `artifact_record` | [CAP-MEDIA-011](pages/MEDIA.md#cap-media-011)、[CAP-MEDIA-012](pages/MEDIA.md#cap-media-012) |
| `conversation_list` | [CAP-CONV-001](pages/CONV.md#cap-conv-001)、[CAP-PROJ-001](pages/PROJ.md#cap-proj-001) |
| `dot_ongoing_create` | [CAP-MEDIA-022](pages/MEDIA.md#cap-media-022)、[CAP-PROJ-016](pages/PROJ.md#cap-proj-016) |
| `employee_message` | [CAP-CONV-004](pages/CONV.md#cap-conv-004)、[CAP-MEDIA-003](pages/MEDIA.md#cap-media-003) |
| `employee_open` | [CAP-PROJ-006](pages/PROJ.md#cap-proj-006)、[CAP-TASK-003](pages/TASK.md#cap-task-003) |
| `events_read` | [CAP-SYS-005](pages/SYS.md#cap-sys-005)、[CAP-TASK-013](pages/TASK.md#cap-task-013) |
| `file_read` | [CAP-MEDIA-005](pages/MEDIA.md#cap-media-005)、[CAP-MEDIA-006](pages/MEDIA.md#cap-media-006)、[CAP-MEDIA-015](pages/MEDIA.md#cap-media-015)、[CAP-MEDIA-021](pages/MEDIA.md#cap-media-021)、[CAP-MEDIA-022](pages/MEDIA.md#cap-media-022) |
| `list_image_models` | [CAP-CFG-010](pages/CFG.md#cap-cfg-010)、[CAP-MEDIA-017](pages/MEDIA.md#cap-media-017) |
| `message_file_get` | [CAP-MEDIA-005](pages/MEDIA.md#cap-media-005)、[CAP-MEDIA-006](pages/MEDIA.md#cap-media-006) |
| `message_get` | [CAP-CONV-002](pages/CONV.md#cap-conv-002)、[CAP-MEDIA-005](pages/MEDIA.md#cap-media-005) |
| `message_submit` | [CAP-CONV-004](pages/CONV.md#cap-conv-004)、[CAP-MEDIA-003](pages/MEDIA.md#cap-media-003) |
| `model_list` | [CAP-CFG-001](pages/CFG.md#cap-cfg-001)、[CAP-CONV-007](pages/CONV.md#cap-conv-007) |
| `owner_action_request` | [CAP-CFG-008](pages/CFG.md#cap-cfg-008)、[CAP-CFG-009](pages/CFG.md#cap-cfg-009)、[CAP-CFG-012](pages/CFG.md#cap-cfg-012)、[CAP-CFG-014](pages/CFG.md#cap-cfg-014)、[CAP-CFG-017](pages/CFG.md#cap-cfg-017)、[CAP-CFG-018](pages/CFG.md#cap-cfg-018)、[CAP-CFG-019](pages/CFG.md#cap-cfg-019)、[CAP-CFG-020](pages/CFG.md#cap-cfg-020)、[CAP-CFG-021](pages/CFG.md#cap-cfg-021)、[CAP-SYS-016](pages/SYS.md#cap-sys-016)、[CAP-SYS-022](pages/SYS.md#cap-sys-022) |
| `project_get` | [CAP-PROJ-003](pages/PROJ.md#cap-proj-003)、[CAP-PROJ-004](pages/PROJ.md#cap-proj-004) |
| `project_memory_get` | [CAP-PROJ-004](pages/PROJ.md#cap-proj-004)、[CAP-PROJ-006](pages/PROJ.md#cap-proj-006)、[CAP-PROJ-007](pages/PROJ.md#cap-proj-007) |
| `project_pin` | [CAP-CONV-001](pages/CONV.md#cap-conv-001)、[CAP-PROJ-003](pages/PROJ.md#cap-proj-003) |
| `project_status` | [CAP-PROJ-009](pages/PROJ.md#cap-proj-009)、[CAP-PROJ-010](pages/PROJ.md#cap-proj-010) |
| `queue_add` | [CAP-CONV-006](pages/CONV.md#cap-conv-006)、[CAP-MEDIA-003](pages/MEDIA.md#cap-media-003) |
| `task_get` | [CAP-TASK-012](pages/TASK.md#cap-task-012)、[CAP-TASK-013](pages/TASK.md#cap-task-013) |
| `turn_outputs` | [CAP-CONV-002](pages/CONV.md#cap-conv-002)、[CAP-MEDIA-010](pages/MEDIA.md#cap-media-010) |

### 仅关联一项能力的 152 个工具

| 能力 | 工具 |
| --- | --- |
| [CAP-CFG-001](pages/CFG.md#cap-cfg-001) | `model_benchmark_list`、`model_defaults_get` |
| [CAP-CFG-002](pages/CFG.md#cap-cfg-002) | `model_defaults_set` |
| [CAP-CFG-003](pages/CFG.md#cap-cfg-003) | `channel_list` |
| [CAP-CFG-004](pages/CFG.md#cap-cfg-004) | `channel_catalog_refresh`、`channel_probe` |
| [CAP-CFG-005](pages/CFG.md#cap-cfg-005) | `channel_discover` |
| [CAP-CFG-006](pages/CFG.md#cap-cfg-006) | `channel_test` |
| [CAP-CFG-007](pages/CFG.md#cap-cfg-007) | `channel_label_set`、`channel_model_set` |
| [CAP-CFG-008](pages/CFG.md#cap-cfg-008) | `channel_delete_request` |
| [CAP-CFG-009](pages/CFG.md#cap-cfg-009) | `channel_cleanup_request` |
| [CAP-CFG-010](pages/CFG.md#cap-cfg-010) | `image_config_list` |
| [CAP-CFG-011](pages/CFG.md#cap-cfg-011) | `image_config_select` |
| [CAP-CFG-012](pages/CFG.md#cap-cfg-012) | `image_config_update` |
| [CAP-CFG-013](pages/CFG.md#cap-cfg-013) | `image_config_probe` |
| [CAP-CFG-014](pages/CFG.md#cap-cfg-014) | `image_config_delete_request` |
| [CAP-CFG-015](pages/CFG.md#cap-cfg-015) | `cloudflare_discover`、`cloudflare_status`、`connection_status`、`connection_test` |
| [CAP-CFG-016](pages/CFG.md#cap-cfg-016) | `cloud_resource_list`、`cloudflare_call` |
| [CAP-CFG-021](pages/CFG.md#cap-cfg-021) | `request_secret_input` |
| [CAP-CFG-022](pages/CFG.md#cap-cfg-022) | `codex_skill_list`、`codex_skill_set` |
| [CAP-CFG-023](pages/CFG.md#cap-cfg-023) | `codex_experiment_list`、`codex_experiment_set` |
| [CAP-CFG-024](pages/CFG.md#cap-cfg-024) | `cloud_change_request` |
| [CAP-CONV-001](pages/CONV.md#cap-conv-001) | `conversation_search` |
| [CAP-CONV-002](pages/CONV.md#cap-conv-002) | `message_list` |
| [CAP-CONV-003](pages/CONV.md#cap-conv-003) | `conversation_create`、`conversation_rename` |
| [CAP-CONV-004](pages/CONV.md#cap-conv-004) | `submission_get` |
| [CAP-CONV-005](pages/CONV.md#cap-conv-005) | `execution_get`、`turn_interrupt` |
| [CAP-CONV-006](pages/CONV.md#cap-conv-006) | `queue_dispatch`、`queue_edit`、`queue_list`、`queue_move`、`queue_remove`、`queue_retry` |
| [CAP-CONV-007](pages/CONV.md#cap-conv-007) | `conversation_effort_set`、`conversation_model_get`、`conversation_model_set` |
| [CAP-CONV-008](pages/CONV.md#cap-conv-008) | `conversation_archive_set` |
| [CAP-CONV-009](pages/CONV.md#cap-conv-009) | `conversation_details` |
| [CAP-CONV-010](pages/CONV.md#cap-conv-010) | `conversation_copy`、`conversation_fork` |
| [CAP-CONV-011](pages/CONV.md#cap-conv-011) | `conversation_transfer` |
| [CAP-CONV-012](pages/CONV.md#cap-conv-012) | `conversation_summarize` |
| [CAP-CONV-013](pages/CONV.md#cap-conv-013) | `conversation_forward`、`forward_targets` |
| [CAP-CONV-014](pages/CONV.md#cap-conv-014) | `message_forward` |
| [CAP-CONV-015](pages/CONV.md#cap-conv-015) | `message_copy` |
| [CAP-CONV-016](pages/CONV.md#cap-conv-016) | `conversation_review` |
| [CAP-CONV-017](pages/CONV.md#cap-conv-017) | `conversation_revert_request` |
| [CAP-CONV-018](pages/CONV.md#cap-conv-018) | `context_get`、`context_policy_set` |
| [CAP-CONV-019](pages/CONV.md#cap-conv-019) | `context_compact` |
| [CAP-CONV-020](pages/CONV.md#cap-conv-020) | `goal_get`、`goal_set` |
| [CAP-CONV-021](pages/CONV.md#cap-conv-021) | `goal_clear_request` |
| [CAP-CONV-022](pages/CONV.md#cap-conv-022) | `question_answer`、`question_get` |
| [CAP-MEDIA-001](pages/MEDIA.md#cap-media-001) | `file_upload` |
| [CAP-MEDIA-004](pages/MEDIA.md#cap-media-004) | `room_post` |
| [CAP-MEDIA-013](pages/MEDIA.md#cap-media-013) | `artifact_list` |
| [CAP-MEDIA-015](pages/MEDIA.md#cap-media-015) | `artifact_open` |
| [CAP-MEDIA-016](pages/MEDIA.md#cap-media-016) | `web_output_create` |
| [CAP-MEDIA-017](pages/MEDIA.md#cap-media-017) | `generate_image`、`image_generate` |
| [CAP-MEDIA-018](pages/MEDIA.md#cap-media-018) | `edit_image`、`image_edit` |
| [CAP-MEDIA-019](pages/MEDIA.md#cap-media-019) | `image_border` |
| [CAP-MEDIA-020](pages/MEDIA.md#cap-media-020) | `photo_job_create` |
| [CAP-MEDIA-021](pages/MEDIA.md#cap-media-021) | `photo_job_get` |
| [CAP-MEDIA-022](pages/MEDIA.md#cap-media-022) | `dot_ongoing_list` |
| [CAP-PROJ-001](pages/PROJ.md#cap-proj-001) | `project_list` |
| [CAP-PROJ-007](pages/PROJ.md#cap-proj-007) | `room_messages` |
| [CAP-PROJ-008](pages/PROJ.md#cap-proj-008) | `project_progress` |
| [CAP-PROJ-010](pages/PROJ.md#cap-proj-010) | `project_activity` |
| [CAP-PROJ-011](pages/PROJ.md#cap-proj-011) | `project_entries` |
| [CAP-PROJ-012](pages/PROJ.md#cap-proj-012) | `project_entry_get` |
| [CAP-PROJ-013](pages/PROJ.md#cap-proj-013) | `project_draft_create` |
| [CAP-PROJ-014](pages/PROJ.md#cap-proj-014) | `project_drafts` |
| [CAP-PROJ-016](pages/PROJ.md#cap-proj-016) | `public_source_read` |
| [CAP-SYS-001](pages/SYS.md#cap-sys-001) | `system_status` |
| [CAP-SYS-002](pages/SYS.md#cap-sys-002) | `version_get` |
| [CAP-SYS-003](pages/SYS.md#cap-sys-003) | `web_update` |
| [CAP-SYS-004](pages/SYS.md#cap-sys-004) | `thread_residency` |
| [CAP-SYS-005](pages/SYS.md#cap-sys-005) | `external_activity_list` |
| [CAP-SYS-006](pages/SYS.md#cap-sys-006) | `diagnostics_list` |
| [CAP-SYS-008](pages/SYS.md#cap-sys-008) | `workspace_current_tasks`、`workspace_get` |
| [CAP-SYS-009](pages/SYS.md#cap-sys-009) | `schedule_list` |
| [CAP-SYS-010](pages/SYS.md#cap-sys-010) | `workspace_layout_get`、`workspace_tile_set` |
| [CAP-SYS-011](pages/SYS.md#cap-sys-011) | `workspace_tile_message` |
| [CAP-SYS-012](pages/SYS.md#cap-sys-012) | `workspace_preference_get`、`workspace_preference_set` |
| [CAP-SYS-013](pages/SYS.md#cap-sys-013) | `computer_capabilities`、`computer_permissions` |
| [CAP-SYS-014](pages/SYS.md#cap-sys-014) | `computer_click`、`computer_open_url`、`computer_press_key`、`computer_screenshot`、`computer_scroll`、`computer_type_text` |
| [CAP-SYS-018](pages/SYS.md#cap-sys-018) | `topic_get`、`topic_list` |
| [CAP-SYS-019](pages/SYS.md#cap-sys-019) | `topic_draft_put` |
| [CAP-SYS-020](pages/SYS.md#cap-sys-020) | `profile_candidates`、`profile_rules` |
| [CAP-SYS-021](pages/SYS.md#cap-sys-021) | `profile_propose` |
| [CAP-SYS-023](pages/SYS.md#cap-sys-023) | `deployment_request` |
| [CAP-SYS-024](pages/SYS.md#cap-sys-024) | `maintenance_request` |
| [CAP-SYS-025](pages/SYS.md#cap-sys-025) | `data_delete_request` |
| [CAP-SYS-026](pages/SYS.md#cap-sys-026) | `repository_change_request` |
| [CAP-SYS-027](pages/SYS.md#cap-sys-027) | `repair_task_create` |
| [CAP-SYS-028](pages/SYS.md#cap-sys-028) | `repair_diff` |
| [CAP-SYS-029](pages/SYS.md#cap-sys-029) | `repository_get` |
| [CAP-SYS-030](pages/SYS.md#cap-sys-030) | `dot_briefing` |
| [CAP-SYS-031](pages/SYS.md#cap-sys-031) | `activity_list` |
| [CAP-SYS-032](pages/SYS.md#cap-sys-032) | `ingress_status` |
| [CAP-SYS-033](pages/SYS.md#cap-sys-033) | `usage_get` |
| [CAP-SYS-034](pages/SYS.md#cap-sys-034) | `share_link` |
| [CAP-SYS-035](pages/SYS.md#cap-sys-035) | `external_send_request` |
| [CAP-TASK-001](pages/TASK.md#cap-task-001) | `employee_list` |
| [CAP-TASK-002](pages/TASK.md#cap-task-002) | `employee_status` |
| [CAP-TASK-005](pages/TASK.md#cap-task-005) | `employee_model_set` |
| [CAP-TASK-006](pages/TASK.md#cap-task-006) | `delegate_task`、`task_delegate` |
| [CAP-TASK-007](pages/TASK.md#cap-task-007) | `create_background_task`、`task_create` |
| [CAP-TASK-008](pages/TASK.md#cap-task-008) | `followup_background_task`、`task_followup` |
| [CAP-TASK-009](pages/TASK.md#cap-task-009) | `report_background_progress` |
| [CAP-TASK-010](pages/TASK.md#cap-task-010) | `task_report` |
| [CAP-TASK-011](pages/TASK.md#cap-task-011) | `task_progress_list` |
| [CAP-TASK-012](pages/TASK.md#cap-task-012) | `list_tasks`、`task_list` |
| [CAP-TASK-014](pages/TASK.md#cap-task-014) | `task_register` |
| [CAP-TASK-015](pages/TASK.md#cap-task-015) | `task_stop` |
| [CAP-TASK-016](pages/TASK.md#cap-task-016) | `task_reconcile` |
| [CAP-TASK-017](pages/TASK.md#cap-task-017) | `task_redeliver` |
| [CAP-TASK-019](pages/TASK.md#cap-task-019) | `employee_growth_get` |
| [CAP-TASK-020](pages/TASK.md#cap-task-020) | `employee_rule_propose` |
| [CAP-TASK-022](pages/TASK.md#cap-task-022) | `disable_rule_request` |
| [CAP-TASK-024](pages/TASK.md#cap-task-024) | `employee_rule_remove_request` |
| [CAP-TASK-027](pages/TASK.md#cap-task-027) | `room_list` |
