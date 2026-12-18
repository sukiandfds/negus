# windows/server/models/model-provider-config.mjs

- 行数：201
- 概括：导出 CURRENT_MODEL_PROVIDER_ID、GROK_MODEL_PROVIDER_ID、GROK_MODEL_ID、validProviderId、helperScript、statusError

## 依赖

- `../persistence/json-file.mjs`
- `@iarna/toml`
- `node:child_process`
- `node:fs/promises`
- `node:path`
- `node:util`

## 导出

- `const CURRENT_MODEL_PROVIDER_ID` = "current";
- `const GROK_MODEL_PROVIDER_ID` = "fusheng-grok";
- `const GROK_MODEL_ID` = "grok-4.6";
- `const validProviderId` = (id) => id.length <= 80 && (providerIdPattern.test(id) || sharedProviderIdPattern.test(i
- `const helperScript` = path.resolve(import.meta.dirname, "../../scripts/model-provider-credential.ps1");
- `const statusError` = (message, statusCode) => Object.assign(new Error(message), { statusCode });
- `const clean` = (value, maxLength = 400) => String(value || "").trim().slice(0, maxLength);
- `const normalizeProvider` = (value) => {
- `const defaultModelProviders` = () => [
- `const requireProviderId` = (providerId) => {
- `const protectCredentialWithDpapi` = (secret, {
- `const createModelProviderCredentialStore` = ({
- `const renderModelProviderConfig` = ({
- `const ensureCodexHome` = async ({ runtimeRoot, provider, credentialStore, credentialHelper, projectRoot, sharedCo

## 存储键/事件名

- `node:path`
- `node:util`

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
