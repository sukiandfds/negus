# windows/server/image-generation/image-settings.mjs

- 行数：105
- 概括：导出 imageInstallationRoot、defaultBaseUrl、defaultLegacyModel、defaultFastModel、unconfiguredFastModel、defaultOutputDirectory

## 依赖

- `node:crypto`
- `node:fs/promises`
- `node:path`
- `node:url`

## 导出

- `const imageInstallationRoot` = process.env.NEGUS_INSTALL_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.ur
- `const defaultBaseUrl` = "https://api.happyevering.xyz/v1";
- `const defaultLegacyModel` = "gpt-image-2";
- `const defaultFastModel` = "gpt-image-2.5-flare";
- `const unconfiguredFastModel` = "gpt-image-2.6-flare";
- `const defaultOutputDirectory` = path.join(imageInstallationRoot, "runtime/generated-images");
- `const imageSettingsFile` = path.join(imageInstallationRoot, "runtime/image-settings.json");
- `const publicImageSettings` = (data) => ({ ...data, configurations: data.configurations.map(entry => {
- `const validateImageEndpoint` = (value) => {
- `const requireImageConnection` = (entry) => {
- `const createImageSettingsStore` = (file = imageSettingsFile) => {

## 环境变量

- `NEGUS_INSTALL_ROOT`

## 存储键/事件名

- `node:crypto`
- `node:path`
- `node:url`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
