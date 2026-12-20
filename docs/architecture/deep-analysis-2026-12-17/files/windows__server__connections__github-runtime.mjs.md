# windows/server/connections/github-runtime.mjs

- 行数：23
- 概括：导出 githubBinDirectory、githubEnvironment

## 依赖

- `node:child_process`
- `node:os`
- `node:path`
- `node:url`

## 导出

- `const githubBinDirectory` = path.join(root, 'runtime', 'bin');
- `const githubEnvironment` = (env = process.env) => ({

## 环境变量

- `NEGUS_INSTALL_ROOT`

## 存储键/事件名

- `node:os`
- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
