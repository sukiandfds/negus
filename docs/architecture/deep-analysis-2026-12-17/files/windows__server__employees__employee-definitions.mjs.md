# windows/server/employees/employee-definitions.mjs

- 行数：43
- 概括：导出 builtInEmployeesRoot、loadEmployeeDefinitions

## 依赖

- `../../../scripts/negus-service-common.mjs`
- `node:fs/promises`
- `node:path`

## 导出

- `const builtInEmployeesRoot` = path.join(root, "employees");
- `const loadEmployeeDefinitions` = async (sourceRoot = builtInEmployeesRoot, workRoot = sourceRoot) => {

## 存储键/事件名

- `node:path`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
