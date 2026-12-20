# macos/scripts/injector.mjs

- 行数：1822
- 概括：导出 earlyPayloadFor

## 依赖

- `./image-metadata.mjs`
- `node:child_process`
- `node:crypto`
- `node:fs`
- `node:fs/promises`
- `node:path`
- `node:url`
- `node:util`

## 导出

- `function earlyPayloadFor` (payload, revision) {

## 内部/顶层函数

- `parseArgs`
- `validatedDebuggerUrl`
- `isValidCdpPageTarget`
- `listAppTargets`
- `probeSession`
- `waitForCodexProbe`
- `connectTarget`
- `connectCodexTargets`
- `assertContainedPath`
- `loadTheme`
- `loadStaticPayloadAssets`
- `invalidateStaticPayloadAssets`
- `loadPayload`
- `applyToSession`
- `nextOperationToken`
- `operationUiExpression`
- `updateOperationUi`
- `bestEffortOperationUi`
- `presentOperationUi`
- `removeFromSession`
- `verifyRemovedSession`
- `verifySession`
- `waitForVerifiedSession`
- `capture`
- `operationKindMessage`
- `runBeginOperation`
- `runFinishOperation`
- `runOneShot`
- `watchPayloadSources`
- `readOperationState`
- `writeModeAck`
- `isFreshBusyOperation`
- `watchOperationState`
- `runWatch`
- `runOneShotAndExit`

## 存储键/事件名

- `node:crypto`
- `node:fs`
- `node:path`
- `node:url`
- `node:util`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
