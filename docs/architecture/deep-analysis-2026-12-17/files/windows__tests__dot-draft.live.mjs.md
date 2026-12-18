# windows/tests/dot-draft.live.mjs

- 行数：92
- 概括：Opt-in only. Uses the configured model for three calls on synthetic data. Run from the install root with Node 24 and NEGUS_DOT_LIVE=1.

## 文件说明

Opt-in only. Uses the configured model for three calls on synthetic data. Run from the install root with Node 24 and NEGUS_DOT_LIVE=1.

## 依赖

- `../server/models/model-provider-service.mjs`
- `../server/tasks/model-policy.mjs`
- `./fixtures/dot-ongoing-fixture.mjs`
- `node:assert/strict`
- `node:crypto`
- `node:fs/promises`
- `node:os`
- `node:path`

## 内部/顶层函数

- `verifyDraft`

## 环境变量

- `NEGUS_DOT_LIVE`

## 存储键/事件名

- `node:crypto`
- `node:os`
- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
