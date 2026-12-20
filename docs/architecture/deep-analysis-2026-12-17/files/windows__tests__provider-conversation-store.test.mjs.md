# windows/tests/provider-conversation-store.test.mjs

- 行数：968
- 概括：脚本/模块（无导出）

## 依赖

- `../server/conversations/jsonl-conversation-store.mjs`
- `../server/conversations/provider-conversation-store.mjs`
- `../server/tasks/background-service.mjs`
- `node:assert/strict`
- `node:fs/promises`
- `node:os`
- `node:path`
- `node:test`

## 环境变量

- `NEGUS_INSTALL_ROOT`

## 存储键/事件名

- `channel-a::model-a`
- `current::new-model`
- `deepseek::deepseek-flash`
- `deepseek::gpt-6.1-sol`
- `deepseek::not-in-catalog`
- `external::original-model`
- `node:os`
- `node:path`
- `node:test`
- `old-provider::old-model`
- `other::pending-model`
- `target-provider::new-model`
- `vip::actual`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
