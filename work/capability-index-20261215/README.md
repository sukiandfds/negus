# 2026-12-15 员工查询同事任务

两项可用记录的跨员工对照，四次首读前查找均为零。缺第三类原单，未满足三类六次完整验收。未发布、重启、操作真实界面或做线上验收。

## 固定题目和记录

每次只追加换行和一个完整编号。题目为“查一下技术研发这几项任务现在什么状态，已有结果或阻塞原因是什么，把能打开原任务的入口给我。”使用 astr / gpt-6.3-astra / low。

- A 为 `05a03044-396c-47f0-a543-40382762fc14`，执行 completed。修正上下文复用，6 项验证通过，本机请求数据量约降 47%，未上线。回传 failed，尝试一次，来源对话未确认收到。[打开原任务](/?thread=01a27588-63cc-7471-b3ce-43b56d5789a5&agent=developer&conversation=handoff-8288aa5c39e8534d60417b4dfbe1bd28)
- B 为 `8641907e-1a47-460e-b9d4-d1db01fd7fde`，执行 interrupted。重启时已超过 30 分钟没有活动，原单无交付结果和回传记录。用作有明确阻塞原因的样本，未改成 failed 或 paused。[打开原任务](/?thread=01a27581-88b3-7c20-9bf8-e11fcf0a1ac9&agent=developer&conversation=handoff-a9efff2af669c2a136c1a2ee2dd40544)
- 开始时技术研发 102 条，86 completed、14 interrupted、1 failed、1 running。唯一 failed 为内部 external 主对话轮次，公开任务过滤该类。没有 paused，公开原单也未找到待决定项。B 若要求严格的 failed 枚举则仍缺该类。没有造单、改状态或删除对话。待出现真实第三类后需重新固定同题六次。

[逐次 MCP 编号、完整结果及链接](readback.json)来自模型实际 list_tasks 输出，逐字段对照独立 task_get 和原账本。两项原始记录来自 runtime/ui-feishu/employee-tasks/tasks.json。隔离副本每次只装入这两条及原投递记录。改后逐条核对任务和投递内容不变。项目读取预检在计时前完成，没有给模型答案。按研发项目读这两条旧派工返回项目未授权，按运营管理原项目读则 task_get 一次即齐全。

## 跨员工同题对照

运营管理原公开线程 01a15f38-49e6-73c2-bf8b-51234feb3afa 派给技术研发。隔离采用原公开绑定，每次新建独立原生线程和 Codex home，不注入旧对话正文。公开对话编号保留，区别于另外四对全新研发主对话。前两次跨员工基线存在约 54 秒重叠，其余顺序执行。隔离客户端注册了 45 个工具，实际服务依赖和接入工具数会有差异。

|运行|题|查找|调用|准备至轮次开始 ms|首 token ms|工具 ms|轮内其余 ms|接收至答案 ms|答案后回执 ms|
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
|peerBase-DyNizG|A|2|10|60|3756|50|80859|80969|1551|
|peerBase-1RUnae|B|1|10|66|4147|946|87446|88458|50|
|peerBase-AbKUcR|A|1|7|63|3756|338|64240|64641|143|
|peerBase-I6JErO|B|2|10|66|4158|177|81115|81358|14|
|peerAfter-uGwSdC|A|0|2|50|3450|14|23033|23097|284|
|peerAfter-q3eo7b|B|0|2|55|3400|17|23123|23195|78|
|peerAfter-hW49GK|A|0|4|54|4475|51|35244|35349|13|
|peerAfter-tVPJ5w|B|0|2|64|3340|14|24205|24283|243|

- 调用中位数 10 → 2，降 80%。按模型原生 custom_tool_call 计，一次 functions.exec 内嵌多个调用只算一次。首读前查找计首次 MCP 业务读取前执行查工具或查入口的调用。独立看原生 MCP 和命令执行事件，改前为 9、14、8、13，改后为 2、2、3、2。
- 端到端中位数 81,163.5 → 23,739 毫秒，降 70.75%。从员工 sendMessage 收到题目到原生 final_answer 完整记录。准备时长含调度和提交，排队未单独暴露。工具取原生 item/started 至 item/completed 区间并集。轮内其余含模型、传输、编排及间隔。首 token 取 task_complete.time_to_first_token_ms，已计入轮内。服务商纯推理时间缺字段。准备、工具、轮内其余三项加总等于端到端。回执为答案后到员工完成通知，另列，网页渲染与公网未测。
- 基线四次状态和链接均对应原单，DyNizG 额外提到来源正文，1RUnae 带入关联主任务，未将这些额外说法算成本单结果。基线模型自行检索本地目录、实现和关联信息，存在接触固定任务以外上下文的偏差。改后四次均一次读任务，未追问，状态、结果或原因、原入口逐项一致。员工另有隔离话题草稿操作，hW49GK 还查了 conv_session 并尝试 topic_draft_put，缺 project 被拒。均计入总调用。任务查询只读，整个隔离会话仍有话题记录写入。
- [全部时间线](timeline.jsonl)逐行包含原生文件路径、线程、轮次、题目、调用标签、最终答案、时间戳和用量。[逐次统计](runs.tsv)中 first、total 分别为查找和总调用，exact 表示至少一处原链接逐字一致。原生文件、请求原文、工具清单和测量脚本留在本机 runtime/index-check，按 key 定位。新研发对话的 before 与 linked 各四次，工具中位数 8 → 1，答案耗时 72,041.5 → 16,261.5 毫秒。after 和 final 两个中间版本有查工具或链接含不可见字符的问题，原记录一并保留。两次建连排查分别遇到缺绑定和空线程恢复，另有只读预检，均无完整答案，未纳入完成轮次。
- 研发首次基线用修改前工作区。跨员工补测在改动后使用 base.mjs 加载修改前业务源码，原有未提交文件从改前备份读取，其余回读 5490b06。改前两组工具清单哈希相同。两组分开报告。需求要求的全新跨员工公开对话、三类六次未全部覆盖。
- 最近七天抽查截止 2026-12-15 12:35 北京时间。12 月 12 日 17:07 的 01a22800 线程提出在主对话询问任务进度，12 月 14 日 01:52 的 01a27046 线程询问当前工作，23:58 的 01a27470 线程询问是否完成。可见日常进度追问，未把这些记录当同题样本。

## 实现和缓存

- [实际注入样例](generated.txt)截自 peerAfter-uGwSdC 的 turn/start，版本 74438f6ce04d436f。external-assistant/routes.mjs 在服务初始化时复用 tools.mjs 实际注册，mcp-tool-groups.mjs 只选已注册动作，以 mcp-groups 下六个领域文件的网页入口、用途、动作和经参数校验的常用示例生成索引。独立工具取注册描述和插件元数据。conversations/capability-index.mjs 生成版本，conversation-prompt.mjs 放在系统规则后、工具手册目录和岗位前。现有 tool-guides/catalog.json 继续生成按需手册目录。样例仅为证据。注册变化后重新初始化即可再生成。
- 网页 GET /api/tasks → tasksWithDelivery → withTaskDetails。项目 MCP task_get、task_list → task-queries.mjs → tasksWithDelivery。来源 MCP source_task.list_tasks → handoff-tools.mjs → employee-task-extension.mjs 或 group-task-service.mjs → sourceTaskRows → withTaskDetails。共用任务内核、投递和 conversations/links.mjs。旧同事派工核对来源员工、公开线程和对话编号，独立工作项目保持原归属。只读无来源轮次时不再入队。网页 ContentRenderer.tsx 识别 /?thread=，四次链接均逐字匹配。未做界面验证。
- astr 的原生 token_usage_record.usage 可读 input_tokens、cached_input_tokens、cache_write_input_tokens。timeline 的 usage 三元组按此顺序。跨员工基线 41 条有 37 条命中，改后 14 条有 10 条命中，八次首请求均为 0 命中，后续有命中。写入字段全为 0。未取得供应商原始响应或独立写入计费明细。没有用时延推断缓存命中。
- 原生 additional_tools 定义和顺序在跨员工八次 SHA-256 前八位均为 437f6d37。实际 tools/list 含顺序的哈希 c439131b → 785725a4，变化来自任务参数及说明。请求开发者提示与原生记录逐次哈希相同，改前 4c8b363f，改后 9c543778。索引从第 2208 个字符偏移开始，先于原工具目录和动态上下文。首请求输入中位数 21,179.5 → 23,423，索引增加约 2,244 token。没有观测到同版本内需修复的前缀漂移。隔离清单包含工作区其他待提交变更，单独检出本提交会随注册情况生成不同版本。
- 定向测试 capability-index.test.mjs 的两项及 source-task-group-status.test.mjs 的 ordinary conversation lists、risk notice stays 两项通过。覆盖删改注册、稳定前缀、编号筛选、来源隔离、群入口和普通来源。提交仅包含本批差异。
