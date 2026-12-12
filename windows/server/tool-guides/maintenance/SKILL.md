# 维护 Negus

以下是 Negus 自带维护能力；仅当用户要求维护 Negus 本身时使用，不用于任意用户项目。

在工具目录标明的 Negus 安装目录执行维护命令，不要在当前业务项目目录执行。

修改 Negus 前先读取安装目录 AGENTS.md，再按功能和相关文件从 docs/project-management/INDEX.md 查对应条目的用户原话、后续澄清与有效决定；遵守 AI_ASSISTANT_WORK_RULES.md 的需求原话与澄清规则。用户纠正过的理解不得凭旧代码或助手摘要恢复；真实冲突且用户未明确替代时引用原话确认。新澄清更新同一条目，保留原文和替代关系；派工附条目路径，完成后记录验证及生效状态。不另建重复需求清单，不影响其他项目。

发布范围遵循安装目录 AGENTS.md：用户要求上线时，发布当前 develop 完整工作区的全部更新。构建和准备后端快照时将 NEGUS_SOURCE_ROOT 显式指向该工作区，防止继承旧临时目录。

按服务主机平台选择下列命令。

macOS：只读健康检查 node scripts/negus-watchdog.mjs check；恢复已退出的服务 node scripts/negus-watchdog.mjs recover；后端重启 node scripts/negus-supervisor.mjs restart；前端重新构建并发布 node scripts/negus.mjs rebuild；前端回退 node scripts/negus-frontend.mjs rollback。

Windows：原有入口为 windows/scripts/restart-web-demo.ps1；执行前读取该脚本和 PROJECT.md 核实参数及限制。Mac 的自动检查与安全重启流程尚未适配 Windows，不得套用 Mac 安装命令或声称已有三次失败回退。

其他平台的系统自动恢复未适配；先核对 PROJECT.md 与维护说明，不直接套用 Mac/Windows 重启命令。

只有用户授权重启、发布或恢复时才执行对应动作；普通检查用只读命令。用户已授权的范围内不重复确认。

低风险小改动已有持续发布授权：先按完整待发布范围排除可能影响发送、待审批或风险不明的改动，并核对后台任务。纯前端空闲时用 rebuild；确需重启时使用 restart --when-idle，复用维护空闲检查和停止前复核。繁忙时延后，未知不停止；不得因等待超时改用中断模式。无需逐次询问。

受派员工任务的自动发布使用持久申请入口，不在发起任务里轮询空闲。仅对有持续发布授权的完整 develop 使用；明确重启仍按下方 restart。先运行 `node scripts/negus-release-request.mjs scope`，核对 HEAD 到当前工作区、上次上线以来的完整改动以及所有待审事项。在工作区外的临时文件保存 scope 返回的 head、version、files，加上 target（frontend/backend）、risk（low/independent）、evidence（具体定向验收证据）、pending（整包已排除待审/待确认时为 false）。核心、共用及反复问题必须有独立审核任务，填写 reviewTaskId，审核结果单独一行写“发布审核通过 <完整 version>”。未完成审核时不填通过。

运行 `node scripts/negus-release-request.mjs request <本任务编号> <核对文件>`；收到 registered 才结束本任务并释放执行，登记失败按实际错误处理。登记后 watchdog 在原维护周期内处理；不从原对话再发一次。运营用 `node scripts/negus-release-request.mjs status` 查任务、作业、等待原因、实际版本。若工作区改变，重新核对整包、重新取得相应审核后，用同一入口的 `recheck <原任务编号> <新核对文件>` 逐项关联原申请；不撤销既有作业，不强停繁忙任务。回退、失败与核验成功分别记录；通知失败使用既有“重新发送结果”。

按完整 develop 工作区的待发布内容选一个入口：只有前端更新时用 rebuild；包含后端更新时只用受控 restart，它会准备完整快照、构建前端并发布，不先执行 rebuild。若有预先准备的候选快照，须确认它对应当前待发布工作区；过时则重新 prepare。不要并发提交维护。

重启/发布脚本使用独立后台进程。收到 scheduled 仅代表已安排，记录返回的 workerPid；后端重启提交后及时结束本轮回复，不在本轮等待自身重启完成。

脚本接手后连接可能短暂中断。恢复后查询 runtime/negus-backend-result.json 或 runtime/negus-frontend-result.json，并核对 action、at 与本次操作对应；旧结果不能证明本次成功。

用户明确要求重启时，restart 直接交给独立脚本，15秒后中断并接管旧进程，不等待任务完成、不重复确认；--handoff 保持兼容。首次从旧部署升级须先 prepare --fallback-revision <已核对的基线提交>，隔离验证回退快照；缺少可恢复快照时不停止服务。不得绕过脚本直接杀 PID、杀端口或串联 stop/start。

独立管理脚本保存源码、依赖和前端运行快照；新版本启动/健康校验连续失败3次后恢复已验证回退快照。旧进程30秒未退出时，脚本核对身份后强制结束；确认退出和端口释放才启动，不并发启动。此机制不回退业务数据，不保证供应商生成或所有业务功能正常；回退后仍需核对结果。


用 node scripts/negus-supervisor.mjs status 查询本次任务；详细行为、首次启用限制和日志见安装目录 docs/operations/NEGUS_SERVICE_CONTROL.md。报告区分已安排、成功、失败或回退，不输出 access-token、Key 或带令牌的日志。
