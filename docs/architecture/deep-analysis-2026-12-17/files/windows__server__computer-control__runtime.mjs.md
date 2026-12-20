# windows/server/computer-control/runtime.mjs

- 行数：4
- 概括：导出 installRoot、helperPath

## 依赖

- `node:path`
- `node:url`

## 导出

- `const installRoot` = process.env.NEGUS_INSTALL_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.ur
- `const helperPath` = path.join(installRoot, 'runtime/Negus Computer.app/Contents/MacOS/NegusComputer');

## 环境变量

- `NEGUS_INSTALL_ROOT`

## 存储键/事件名

- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
