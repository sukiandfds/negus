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
