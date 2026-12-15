# PM-003 更新记录

### 2026-09-29 18:31 +08:00

- 状态：implemented_pending_review。
- 本次更新：按近期原话核对当前方向，精简核心入口与功能索引，明确资料归属和按需读取路径。
- 用户影响：文档导航更聚焦个人助理工作空间；产品行为与运行服务不变。
- 证据：[文档导航](../../../README.md)、[条目](item.md)。
- 验证：git diff --check 通过；117 处相对链接目标存在，23 个功能编号完整且唯一；调用现有项目管理读取器确认 PM-003 摘要、详情、状态和原话可解析，PM-002 无重复。未运行构建、浏览器或供应商验收，未调用模型。
- 边界：保留历史原话、未定方案和冲突；没有删除换肤代码、提交或推送。

- 2026-11-04：共用Mac/Windows图片解析，保留两边入口，三个Mac安装/打包入口物化完整模块。业务+11/-129，净减118行。用户明确免验证，未运行测试；源码即时供后续启动/打包使用，未更改已安装换肤服务。

- 2026-11-04：对话路由802行拆为100/242/223/130/146行，共841行，净增39行（新增文件计入）。25个路由分支AST提取后逐字一致；17项原路由测试通过，证据/tmp/negus-routes-split-tests.log与/tmp/verify-route-move.mjs。相关测试47通过2失败；原路由通过临时loader替换复跑同样2失败，分别是current::saved-model前缀与前端配置覆盖断言，证据/tmp/negus-routes-related-tests.log、/tmp/negus-routes-baseline-tests.log。本次未改这些行为。当前工具目录无Negus create_background_task/negus_handoffs入口，未派出DeepSeek任务；未绕用户入口。服务未重启，候选待指定验收。

- 2026-11-04：用户同意“改用原生 DeepSeek 子代理验证”。实际派发deepseek-flash/high两次、deepseek-v4-pro/high一次，均在执行前被供应商503拒绝：astra特价分组无可用渠道。请求标识分别202611031629456265676318268d9d6a3d0CabQ、202611031630424344064588268d9d6BfyBdhl6、202611031631404492796778268d9d6KOVBJPD7。无DeepSeek审核结果；已停止重复请求，候选保留、未发布。

### 2026-11-11 取消加载时改写后端源码

- 修改前：`ui-feishu/server/register.mjs` 在加载时用字符串替换改写 `remote-room-demo.mjs`、`request-handler.mjs`、`app-server-client.mjs`、`employee-runtime-service.mjs`，磁盘上的源码不是实际运行的代码；FEAT-001 中曾因只读基础源码得出错误判断，2026-11-10 员工状态不回落的根因也在这层适配。
- 修改后：把加载后的源码原样写回这四个文件，删除改写函数和 `employee-event-integration.mjs`；`register.mjs` 保留为空文件，因为发布清单和管理器仍以 `--import` 传入它。用户可见行为不变。
- 证据：修改前后分别捕获 Node 实际加载的五个文件源码（仅把绝对导入地址换成相对路径），SHA 完全一致。`windows/tests` 在 +08:00 下 544/558，与修改前相同的 13 项既有失败；`employee-runtime.test.mjs` 中两项按未改写旧行为断言的用例改为断言实际运行行为（事件只交给执行跟踪器一次；跨供应商选择保存为待应用）。受影响的 UI 校验 46 通过 1 跳过；TypeScript 通过；隔离实例启动及零员工群 HTTP 流程通过。
- 状态：仅工作区修改，未提交、未发布、未重启；真实供应商和浏览器未验证。部署机若在这四个文件上有未提交改动，拉取时需要手工合并。

### 2026-11-12 17:36 +08:00

- 状态：测试已清理，未发布
- 本次更新：删除 Codex Dream Skin 的 3 个注入测试文件和 `run-tests.ps1` 中对应调用；测试套件由 76 个文件、570 项减为 73 个文件、564 项。
- 用户影响：不再维护已退出产品方向的换肤注入测试；Dream Skin 实现和共用代码暂按“逐步退出”保留。
- 验证：完整后端测试 564 项中 556 通过、7 项既有失败、1 跳过；`git diff --check` 通过。
- 生效状态：仅测试文件与测试脚本修改，不涉及运行服务；未发布、未重启。

<a id="core-structure"></a>

### 2026-12-13 16:01 +08:00 · 本机精简版

- 范围为独立目录 `negus-core`。前端 `ui-feishu/src` 承载应用外壳，列表、聊天与群聊分别在 `ui-feishu/shared/features/{project-directory,conversations,group-chat}`。后端 `windows/server` 的员工、对话、执行、模型与任务分别在 `employees`、`conversations`、`execution`、`models`、`tasks`。MCP 入口在 `external-assistant/tools.mjs`，任务写入和查询分别在 `task-commands.mjs` 和 `task-queries.mjs`。
- 与重构前副本按重命名对照，源码 501 → 521 个，48,769 → 50,672 行，增加 6,666 行、删除 4,763 行。超过 500 行的文件从 7 个降到 0 个，单行超过 500 字符的文件从 15 个降到 0 个。301 至 500 行有 33 个。
- 新旧版对照各通过 173/177 项。另用真实群目录、保留原模型的历史线程、读前读后两次署名版本及当前 MCP 派工入口复核 4 处旧假设。4 组 React 隔离对照通过。隔离实例验证真实模型派工、追加、重启后同线程续聊，网页和 MCP 的 6 条正文与姓名一致。另验普通会话去重、改名与归档恢复、员工主聊、建群、群通知、归档与操作记录。
- 本机 9361 已发布 `feishu-mxljwzkd`，前后端健康。复核 161 项工具名称、输入、说明和标注，原有 2 条委托的正文与署名跨入口一致。

## 2026-12-14 20:15 +08:00 · 质量审查（MCP 实测）

- 状态：implemented_pending_review
- 本次更新：2026-12-14 质量审查：核心入口精简后仍有 20 个条目 138 处旧路径引用；旧证据 ui-feishu/server/register.mjs 已不存在。本轮未修改产品代码，只更新了需求表涉及文件。
- 用户影响：文档与代码结构一致性仍需要持续跟进。
- 证据：work/quality-review-20261214/report.md

### 2026-12-15 · GitHub CI 图片解析缺件

- Actions `49339617027` 的两个 macOS 测试共用 `macos/scripts/image-metadata.mjs`；该入口仍转发到 `b6d3a86` 删除的 Windows 实现。把原实现迁到 macOS 入口，安装和打包随目录复制同一文件。当前工作流已移除 `49129143247` 中引用旧 Windows 换肤脚本的检查。
- 在 macOS 用 Actions 相同的 Node 22.23.5 执行原回归步骤：macOS 三项通过；Windows Node 套件的 125 项失败、11 项取消和 1 项平台跳过在 `5490b06` 基线重现，失败项名单一致。旧模块路径、MCP 分组前的调用名及未纳入仓库的发布快照仍影响该套件。相关静态检查通过，工作流与测试覆盖不变。仅修改本地，未运行新的 Actions 作业。

### 2026-12-15 · Windows Node CI 续办

- 旧目录迁移后，原用例直接引用当前模块；MCP 夹具按当前分组和动作参数调用真实 HTTP、stdio 或原生入口。补齐原生事件格式、员工多订阅、对话请求回执和授权夹具。群消息保留 9 个场景并按现行选人规则测试。自动发布的 6 个子场景使用通用 MCP 创建、核对真实账本任务。
- Node 22.23.5，`CI=true TZ=UTC`，执行原命令 `node --test windows/tests/*.test.mjs`。`5490b06` 基线 313 项：通过 176、失败 125、取消 11、平台跳过 1。当前工作区源码副本 748 项：通过 726、失败 21（含并行范围的 `ops-latency.test.mjs` 1 项）、取消 0、平台跳过 1。另用 `5490b06` 源码和测试改动重跑：743 项，通过 718、失败 24、取消 0、平台跳过 1。基线有模块在加载时失败，修复后运行的用例数增加。日志分别为 `/tmp/negus-ci-baseline.F47bWX/ci-windows-baseline.log`、`/tmp/negus-ci.ix4RhQ/win-full-6.log`、`/tmp/negus-ci-windows-scope.fpwg7x/ci-windows.log`。
- Windows Node 步骤仍失败。指定的旧发布快照 `1797070241695-e21b1bb0` 不在仓库或本机保留列表，当前版本也移除了旧版暂停账本桥接；保留旧版回退断言。桌面、旧群服务和旧后台仍有待迁移的测试，历史、模型和续办仍有行为断言待核对。现有 DPAPI 测试仍按平台跳过；本轮未新增跳过。未重复 macOS 检查，未提交、推送、发布或重启实际服务。
