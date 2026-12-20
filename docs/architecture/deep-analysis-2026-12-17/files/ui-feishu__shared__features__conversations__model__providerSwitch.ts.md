# ui-feishu/shared/features/conversations/model/providerSwitch.ts

- 行数：7
- 概括：导出 switchingTo、switchedTo、settleSwitch

## 依赖

- `./providerSwitchText.js`
- `./types`

## 导出

- `const switchingTo` = (model: string) => ({ modelSwitch: model, modelSwitchState: "switching" as const });
- `const switchedTo` = (model: string) => ({ modelSwitch: model, modelSwitchState: undefined });
- `const settleSwitch` = (message: Pick<SessionMessage, "modelSwitchState"> | undefined, failed: boolean) =>

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
