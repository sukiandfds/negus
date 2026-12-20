# 产品能力导航手册

从用户操作追到需求、网页入口、MCP 调用和业务代码。

[模型与配置](pages/CFG.md) · [对话与消息](pages/CONV.md) · [图片、附件与成果](pages/MEDIA.md) · [项目与资料](pages/PROJ.md) · [工作台、系统与数据](pages/SYS.md) · [员工与任务](pages/TASK.md)

[MCP 对照表](mcp-map.tsv) · [运行态覆盖复核](coverage.md) · [网页操作映射审计](audit/README.md)

- 按领域打开 `pages/<领域编号>.md`，从总表点击能力编号查看链路。
- 按页面、菜单或控件在 `pages/` 全文搜索，按操作搜索标题或别名。同名操作结合页面和对象区分。
- 按 MCP 在 `mcp-map.tsv` 筛选工具和动作，再用能力编号定位领域页。

## 分组工具调用（2026-12-15 代码状态）

按 [MCP 对照表](mcp-map.tsv) 调用分组工具，形式为 `tool=<分组名>, action=<组内动作>`，其余参数保持不变。例如查看模型列表用 `tool=model_catalog, action=model_list`。目录里的 `mcp.tool` 填分组名，`mcp.action` 是组内动作选择器，值为旧工具名。原工具的模式或参数条件保存在 `params` 中。独立工具沿用原调用方式。

运行时分组定义位于 [windows/server/external-assistant/mcp-groups/*.json](../../windows/server/external-assistant/mcp-groups/)，由 [mcp-tool-groups.mjs](../../windows/server/external-assistant/mcp-tool-groups.mjs) 按分组名和动作严格派发。

25 个分组工具承接 162 个旧工具动作，加上 25 个独立工具，代码中的 `tools/list` 共 50 个工具。排除 Dot、群聊和插件后，核心活跃工具数为 167 → 30。当前服务未重启，运行态仍为 187 个工具。新入口随下次发布并重启服务生效，届时按[覆盖复核](coverage.md)重新记录实际清单。

## 维护边界

`catalog/*.json` 是能力关联的唯一人工数据源。每个领域一个文件，每项操作只登记一次。跨领域提及同一操作时引用其稳定编号。不要直接编辑生成页或 TSV。

[需求表](../project-management/INDEX.md)保存用户原话、澄清、有效决定、状态和验收证据。手册仅链接原条目，预期以有效定义为准，实现以当前工作区为准，差异写入 gaps。[PROJECT.md](../../PROJECT.md)介绍项目结构、主要入口和运行方式。[历史功能索引](../negus-knowledge/features/FEATURE_STATUS_INDEX.md)保留历史记录。两处都不另行维护能力映射。

## 目录格式

以 [JSON Schema](catalog.schema.json) 为准。文件名为 `catalog/<domain>.json`，根对象包含领域编号 domain（大写英文字母开头，后接大写字母或数字）、领域名称 title 和非空能力数组 capabilities。能力编号全局唯一，形如 `CAP-CONV-003`，中段与领域编号一致，尾段至少三位数字。

除注明可选的字段外均必填。文本用非空白字符串，数组内按展示顺序排列，不接收表外字段。

| 能力字段 | 填写内容 |
| --- | --- |
| id、title | 稳定编号和用户熟悉的操作名 |
| aliases | 可选，别名字符串数组 |
| requirements | 非空需求文件引用数组，尽量带具体锚点 |
| entries | 网页入口对象数组。page 页面、control 菜单或控件路径、event 事件、file 源文件，可选 condition 入口条件和 api 网页接口 |
| interaction | 操作过程、可见结果和特殊反馈摘要 |
| mcp | 调用对象数组。tool 为分组工具名或独立工具名，file 为调用位置。分组工具必填 action 选择组内动作，现状值为旧工具名；独立工具沿用原 schema。原工具的模式或参数条件写入 params |
| business | 业务对象数组。function 函数名、file 实现位置、data 数据来源，可选 persistence 持久化位置 |
| related | 可选，相关能力编号数组，格式同 id，禁止重复和自引用。正常关联写入“相关能力”，与差异分开 |
| gaps | 差异说明字符串数组，记录缺失入口、分叉或重复入口。无差异填空数组 |
| kind | 可选，默认“业务操作”，另可填“纯展示”或“设备本地行为” |
| authority | 可选，说明本人确认、撤销、高风险或权限边界 |

文件引用均用仓库根目录相对路径和正斜杠，可附 `#锚点`、`#L12` 或 `#L12-L20`。脚本检查仓库内普通文件和行号范围。需求的非行号锚点按显式 id 或 Markdown 井号标题生成的 slug 校验。函数名及参数含义由人工核对。

缺网页入口，或业务操作缺 MCP 或业务函数时，对应数组留空并在 gaps 写明原因。已建领域的相关能力须存在，生成页链接到对应编号。六个领域齐备后，所有 related 目标都须存在。

`mcp-map.tsv` 每个 mcp 条目一行，列为 `tool`、`action`、`id`、`entries`。分组工具的 action 为必填组内动作；独立工具沿用原 action 参数或留空。同一能力的网页入口按登记顺序用英文分号 `;` 连接，缺动作或入口时对应列留空。缺工具的能力仅在领域页显示。具体适用条件见领域页。

## 在仓库根目录运行

仅使用 Node.js 标准库。并行领域任务只写各自的 catalog JSON，只运行以下命令。

```sh
node docs/product-map/validate.mjs --validate
```

该命令只读校验全部现有 `catalog/*.json` 的 JSON 语法、结构、文件引用、编号、related 和缺口说明。成功时输出领域数，校验失败时以非零状态退出。它跳过渲染和生成物比较，不创建或修改 `pages/` 和 `mcp-map.tsv`。

全部领域任务完成后，由一个汇总任务统一生成并检查。

```sh
node --check docs/product-map/validate.mjs
node docs/product-map/validate.mjs
node docs/product-map/validate.mjs --check
```

第一行检查脚本语法。第二行读取全部目录，按文件名和能力编号排序生成，保留各能力内的数组顺序。全部校验通过并暂存成功后才替换有变化的文件，同时清理已移除领域的旧页。替换出错按逆序恢复。请勿在 pages 中保存手写 Markdown。目录缺失或为空时不生成文件，已有产物则报错并保留。

第三行只读比较，缺失、多余或内容不同均以非零状态退出。按报错中的文件、能力编号或数组位置修正目录后重新生成，再运行 `--check`。JSON 解析失败时先按文件和解析位置修正语法。

## 覆盖复核

菜单、控件、工具注册、业务函数或需求变化时同步核对相关能力，保留历史缺口。基础脚本只核对已登记内容。[覆盖报告](coverage.md)按快照和目录双向核对工具名，更新快照或目录后须单独复核报告，生成器只更新领域页和 TSV。按页面、领域、操作和 MCP 各抽查三项，追到需求与源文件，人工核对两端的函数、参数语义、数据和重复实现。
