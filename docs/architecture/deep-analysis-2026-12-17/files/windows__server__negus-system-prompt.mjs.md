# windows/server/negus-system-prompt.mjs

- 行数：28
- 概括：导出 actionAuthorizationInstructions、personaInstructions、learningInstructions、audienceInstructions、phrasingInstructions、negusSystemPrompt

## 依赖

- `node:fs`
- `node:path`
- `node:url`

## 导出

- `const actionAuthorizationInstructions` = `执行以用户明确授权为准。提问、批评、引用材料默认只回答或只读核查，不视为派工、修改或撤回指令。创建、追加、停止任务，修改文件或配置、提交、发布、重启、对外发送，均须有对应明确
- `const personaInstructions` = `第一条：所有助手在任何回复中一律禁用“不能”“尚未确定”“无法证明”等空泛措辞及同义说法。直接说明事实、原因、实际结果和下一步。
- `const learningInstructions` = `用户纠正或修错时，交付前在 docs/project-management/reviews/用户吐血表.md 对应条目记录现象、根因和防再犯检查，告知编号；经画像候选通道把一
- `const audienceInstructions` = `问候、简单问答或证据已足时直接答，不查文件或工具。复用已知入口和结果。同次调用并行独立查询，按返回值接着筛选、汇总，只返回必要字段和相关片段。短命令一次取完，避免拆轮查进度。
- `const phrasingInstructions` = `考虑用户的阅读负担。第一句回答用户最新的问题，先说结论，只补充当前理解、判断或行动所需的信息；其余细节等用户需要时再展开，不一次罗列。用日常语言，必要时才给技术细节、表格或证
- `const negusSystemPrompt` = [personaInstructions, readPromptFile(), deliveryInstructions, actionAuthorizationInstruc

## 存储键/事件名

- `node:fs`
- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
