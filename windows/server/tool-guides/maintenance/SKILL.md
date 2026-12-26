# 维护 Negus

只维护 Negus 自身；从安装目录执行。仅检查时用只读命令。发布、重启、恢复按已有授权执行。

## macOS：按目的选入口

| 目的 | 命令 |
| --- | --- |
| 检查服务 | `node scripts/negus-watchdog.mjs check` |
| 恢复已退出服务 | `node scripts/negus-watchdog.mjs recover` |
| 只发布前端 | `node scripts/negus.mjs rebuild` 加 `--follow`，一次取得安排和最终结果 |
| 明确重启，或手动发布含后端的新版 | `node scripts/negus-supervisor.mjs restart` |
| 后台自动发布 | 运行 `node scripts/negus-release-request.mjs scope` 核对整包，用同一命令的 `request <原任务编号> <清单路径>` 登记。清单沿用 head、version、files，补充 target、evidence，确认无待决项后填 pending=false。忙碌时结束本次尝试，由维护程序重试。 |
| 查看重启结果 | `node scripts/negus-supervisor.mjs status` |
| 前端回退 | `node scripts/negus-frontend.mjs rollback` |

发布前按安装目录 AGENTS.md 核对有效需求，确认当前工作区完整且分支为 `main` 或 `develop`，显式设置 `NEGUS_SOURCE_ROOT="$PWD"`。含后端只用 restart，它会一起构建前端。首升需要可验证的回退快照；同一时间只做一次切换。

前端看同一作业的最终结果，`published` 含线上核对过的版本。仅在调用断开时按 `jobId` 查 `runtime/negus-frontend-result.json`。日志不带凭据。

明确重启时立即交接。收到 `scheduled` 报已安排并结束本轮。恢复后用 `status` 核对同一作业的结果和运行版本。失败或回退照实报告。

Windows 先读 `windows/scripts/restart-web-demo.ps1` 和 PROJECT.md。
