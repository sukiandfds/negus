# 维护 Negus

只维护 Negus 自身；从安装目录执行。仅检查时用只读命令。发布、重启、恢复按已有授权执行。

## macOS：按目的选入口

| 目的 | 命令 |
| --- | --- |
| 检查服务 | `node scripts/negus-watchdog.mjs check` |
| 恢复已退出服务 | `node scripts/negus-watchdog.mjs recover` |
| 只发布前端 | `node scripts/negus.mjs rebuild` |
| 明确重启，或手动发布含后端的新版 | `node scripts/negus-supervisor.mjs restart` |
| 后台自动发布 | 按安装目录维护手册的「后台自动发布」核对整包并登记原任务。忙碌时结束本次尝试，由维护程序重试。 |
| 查看重启结果 | `node scripts/negus-supervisor.mjs status` |
| 前端回退 | `node scripts/negus-frontend.mjs rollback` |

发布前按安装目录 AGENTS.md 核对有效需求和完整 develop，显式设置 `NEGUS_SOURCE_ROOT="$PWD"`。含后端只用 restart，它会一起构建前端。首升需要可验证的回退快照；同一时间只做一次切换。

明确重启不等服务空闲：准备候选，交给独立进程，停机前保存本次待续办任务，新版健康后续办。收到 `scheduled` 就回报已安排；恢复后核对本次作业编号、结果和运行版本。失败或回退照实报告。纯前端通过 `runtime/negus-frontend-result.json` 核对本次结果；日志不带凭据。

Windows 先读 `windows/scripts/restart-web-demo.ps1` 和 PROJECT.md；其他平台先核对维护说明。首次升级、回退及审核细节见安装目录 `docs/operations/NEGUS_SERVICE_CONTROL.md`。
