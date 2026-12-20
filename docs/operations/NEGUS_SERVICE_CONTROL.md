# Negus 服务维护（macOS）

更新：2026-09-30，FEAT-009。当前管理器适用于 Mac；Windows 系统恢复与发行包尚未适配。

## 自带能力与命令

正常新部署完成依赖与前端构建后，执行 `pnpm negus:start`：初始化持久访问凭据、保存并隔离验证初始运行快照、启动服务，并安装登录时及每分钟检查的用户级 LaunchAgent。已有健康旧部署不会被普通 start 擅自切换。

| 操作 | 命令 |
| --- | --- |
| 本地/公网只读检查 | `node scripts/negus-watchdog.mjs check` |
| 恢复已退出的服务 | `node scripts/negus-watchdog.mjs recover` |
| 准备新版及验证回退版本 | `node scripts/negus-supervisor.mjs prepare` |
| 包含后端的发布或重启（同时发布快照前端） | `node scripts/negus-supervisor.mjs restart` |
| 后台自动发布 | `node scripts/negus-release-request.mjs request <任务编号> <核对文件>` |
| 查看任务与最终结果 | `node scripts/negus-supervisor.mjs status` |
| 只有前端更新时发布 | `node scripts/negus.mjs rebuild --follow` |
| 前端静态文件回退 | `node scripts/negus-frontend.mjs rollback` |
| 定时检查状态 | `node scripts/negus-watchdog-macos.mjs status` |

`pnpm negus:restart`、`pnpm negus:backend:restart`、旧 `node scripts/negus-backend.mjs restart` 统一转入独立管理器。另有 `negus:release:prepare`、`negus:restart:status`、`negus:rebuild`。没有准备版本时，restart 会先准备；没有首个回退版本时拒绝停止服务。

从安装目录执行，显式设置 `NEGUS_SOURCE_ROOT="$PWD"` 指向当前 `main` 或 `develop` 分支的完整工作区。前后端一起更新只走 restart。预备快照过期时 restart 会重新准备。

## 后台自动发布

受派员工任务的自动发布使用持久申请入口，不在发起任务里轮询空闲。仅在已获持续发布授权的 `main` 或 `develop` 分支完整工作区使用。明确重启仍按下方 restart。先运行 `node scripts/negus-release-request.mjs scope`，核对 HEAD 到当前工作区、上次上线以来的完整改动以及所有待审事项。Git 工作区的 head 包含提交号和源码内容摘要（commit+摘要）。在工作区外的临时文件原样保存同一次 scope 返回的 head、version、files，加上 target（frontend/backend）、risk（low/independent）、evidence（具体定向验收证据）、pending（整包已排除待审/待确认时为 false）。核心、共用及反复问题必须有独立审核任务，填写 reviewTaskId，审核结果单独一行写“发布审核通过 <完整 version>”。未完成审核时不填通过。

运行 `node scripts/negus-release-request.mjs request <本任务编号> <核对文件>`；收到 registered 才结束本任务并释放执行，登记失败按实际错误处理。登记后 watchdog 在原维护周期内处理；不从原对话再发一次。运营用 `node scripts/negus-release-request.mjs status` 查任务、作业、等待原因、实际版本。若工作区改变，重新核对整包、重新取得相应审核后，用同一入口的 `recheck <原任务编号> <新核对文件>` 逐项关联原申请；不撤销既有作业，不强停繁忙任务。回退、失败与核验成功分别记录；通知失败使用既有“重新发送结果”。

自动发布遇到维护门禁忙碌时，结束本次尝试并记录原因，保留原申请供维护程序重试。旧的 `restart --when-idle` 已移除。用户明确发出重启指令时使用 `restart`。

## 首次从旧部署切换

旧进程内存不是可恢复的源码快照。首次需指定已核对的仓库提交：

`node scripts/negus-supervisor.mjs prepare --fallback-revision <完整提交SHA>`

脚本将该提交的后端代码、当前安装依赖及现有前端产物保存为基线回退版本，在临时数据目录/临时端口实际启动并验证 HTTP API 和页面；这不代表精确还原旧进程内存，也不证明所有历史业务都已验收。Git仅用于旧部署首次取基线；新部署已有初始快照，后续重启不依赖Git。

当前新版同样生成独立快照并构建前端、启动预检。任一准备失败，原服务不停止。

明确重启用 `restart`。命令写入作业和独立进程 PID 后立即交接。收到 `scheduled` 只报已安排，结束本轮。独立进程核对作业、进程归属和端口，停机前保存运行中的可恢复后台任务。服务健康后按原作业续办。恢复后用 `status` 核对同一作业的结果和实际版本。前台对话可能中断。

## 三次失败与恢复

- 源码、Node依赖及前端产物保存在 runtime/releases/，有内容校验和隔离预检记录；工作区后续编辑不改这些快照。
- 独立管理进程也从候选快照运行。停止旧服务前，先持久化已验证的回退指针。
- 停止先使用 SIGTERM；30秒未退出则重新核对进程归属和启动时间，对同一旧进程发送 SIGKILL，再用5秒确认退出与端口释放后继续启动。身份不符或端口仍占用时拒绝启动竞争服务。强制结束可能中断未完成工作。
- 新版就绪后核对项目、页面和实际前端版本。失败先停止本管理器启动的进程，确认退出后重试。
- 新版连续失败3次后恢复回退快照的前端文件和后端代码，并再次验证。回退失败记录 failed，不能承诺一定恢复。
- 成功后保存当前运行快照；管理进程结束。若后端之后退出，定时检查/start 使用已确认的后端运行快照，保留当前已发布的前端，不重新发布快照中的旧页面。定时恢复周期仍为3小时，不是实时可用性保证。
- 对话、附件、访问令牌和供应商配置保持原数据目录，不自动回滚业务数据。此机制不适用于不兼容数据迁移；该类更新必须另行制定迁移与恢复方案。

前端 `rebuild --follow` 一次输出安排回执和同一作业的最终结果。只有 `published` 表示线上版本已核对。省略 `--follow` 只返回安排回执。调用断开时用回执的 `jobId` 对照 `runtime/negus-frontend-result.json`，编号不同须查本次作业日志。构建使用独立依赖，类型检查和打包都通过后才备份、发布和回查。后端回退可能撤回后续单独发布的前端更新。

## 状态与排错

- `runtime/negus-restart-job.json`：任务ID、worker PID、阶段和尝试次数。
- `runtime/negus-backend-result.json`：最终 started、rolled-back 或 failed。scheduled 不是成功；核对 jobId 和时间，不能用旧结果判断本次。
- `runtime/negus-release-state.json`：已确认运行版本及前版；`negus-release-prepared.json`：待切换版本。
- `runtime/negus-backend-worker.log`：独立管理日志；`release-check-*.log`：隔离预检日志。服务日志可能包含访问链接，不直接贴给用户。
- `runtime/negus-watchdog-result.json`：系统定时检查结果。

所有发布/恢复共享操作锁。旧锁所属进程退出后，使用独占 `.lock.recovery` 标记串行清理旧锁，并在取得标记后重新读取锁；其他竞争脚本退出。损坏或无法确认归属的锁仍拒绝自动清理。若清理进程本身崩溃留下 `.lock.recovery`，不递归自动抢占：先核对任务、服务状态及工作区/快照启动的维护进程，确认没有清理或维护任务执行后，才可由维护人员清理对应标记并重试，不能仅凭文件时间删除。快照/备份不自动删除，后续按保留策略清理。

## 提示词与边界

统一规则由 windows/server/maintenance-instructions.mjs 生成，接入普通对话、员工单聊与群聊真实 developerInstructions 链路。提示词识别服务主机平台和安装目录，说明独立交接、结果查询、回退及授权范围。后端加载新版本后生效。

系统检查仅在用户登录后运行，休眠、关机、退出登录时不保证服务。完整下载发行包、Windows实机恢复、无感A/B切换、正在生成任务的无损迁移尚未交付。

## 验证记录

本轮16项定向测试通过，包括真实测试子进程连续失败3次后拉起回退版本、停止失败不启动竞争进程、原有等待任务重启、部署和提示词。基线与新版在临时项目目录实际启动、API/页面/前端版本检查通过；新版TypeScript与Vite构建通过。未发送供应商生成请求。正式切换最终结果以运行结果文件为准。
