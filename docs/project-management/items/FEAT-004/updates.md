# FEAT-004 更新记录

### 2026-07-28 17:43 +08:00

- 状态：pending_review
- 本次更新：新构建会提示刷新且不会自动打断任务，连接状态不再误报电脑离线。
- 用户影响：移动端入口更容易持续使用，真实 PWA 更新流程待验证。
- 证据：`docs/negus-knowledge/features/feature-records/FEAT-004-pwa-device-identity.md`

### 2026-11-06 聊天入口外壳缓存恢复
- 本次缓存修复核查发现AppUpdateNotice仅挂载设置SystemPanel，普通聊天未注册SW；将原组件移至FeishuApp根部，保留用户确认更新、不强制刷新。SW导航复用当前构建缓存先展示，网络后台更新，存储失败仍返回成功网络响应。
- 独立真实Chrome：未打开设置即注册/控制、慢网刷新已有正文、新版本仅提示、确认后更新且保留thread/正文，4项通过。主线程SW导航/配额/存储失败定向测试通过；未发布或重启。依据与完整证据见FEAT-001本次刷新首屏条目及work/cache-startup-2026-11-06。

### 2026-11-06 手机刷新外壳缓存补修（已生效）
- 当前用户反馈手机重新加载仍先消失。将原有更新组件从设置系统面板移至普通聊天主入口，SW导航先返回本构建缓存、网络后台更新；保留确认更新，不自动刷新，不改数据缓存或滚动。
- TypeScript、真实Chrome五项SW场景、完整应用网络写入缓存后的慢网/断网刷新均通过。受控发布feishu-mw4fqhbj，结果时间2026-11-06T03:49:00.644Z；实际API版本一致，后端未重启。证据work/mobile-reload-2026-11-06/published-results.json。隔离手机尺寸验证不代表用户实际手机验收，具体手机表现仍以反馈为准。

## 2026-12-14 20:15 +08:00 · 质量审查（MCP 实测）

- 状态：pending_review
- 本次更新：2026-12-14 质量审查：PWA 资产在 ui-feishu/public/manifest.webmanifest 与 ui-feishu/public/sw.js（构建至 ui-feishu/dist）；设备状态由 windows/server/http/system-routes.mjs 与 ui-feishu/shared/features/device 提供。本轮无 MCP 入口、未做浏览器验收。
- 用户影响：无新验证结论；状态保持待体验。
- 证据：work/quality-review-20261214/report.md
