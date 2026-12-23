# FEAT-006 更新记录

### 2026-07-28 23:19 +08:00

- 状态：in_progress
- 本次更新：确认固定域名可通过香港 VPN 路由到 HKG，但长期稳定线路仍待确定。
- 用户影响：活动任务期间不能切换 VPN/Tunnel，公网入口暂不作为已完成能力。
- 证据：`docs/negus-knowledge/features/feature-records/FEAT-006-stable-remote-access.md`

### 2026-08-06 23:35 +08:00

- 状态：in_progress
- 本次更新：重复验证公网附件上传延迟问题；同一张约 120 KB 图片本机上传约 0.10 秒，公网 `codex.negus.us.ci` 上传约 16.25 秒，首次测试约 10 秒。
- 用户影响：网页端发送图片消息明显慢于纯文字消息；查看已有图片正常。VPN 可能改善线路，但不稳定，不作为长期方案。
- 结论：问题已确认集中在公网 Tunnel/大陆网络的上传方向；Negus 本机上传和保存速度正常。
- 证据：`docs/negus-knowledge/records/NETWORK_UPLOAD_INCIDENT_2026-08-06.md`、当前公网 POST `201` 响应与本机/公网耗时对比。

### 2026-11-12 16:47 +08:00

- 状态：in_progress
- 本次更新：记录“错误令牌限速”暂不纳入需求；不累计错误次数、不返回 429，也不为该限速增加可信代理配置。
- 用户原话：“3.写入需求表，表明这个功能暂不需要。”
- 用户影响：输入错误访问令牌仍会被拒绝，但不会因同一地址的错误次数增加额外限速；现有访问令牌鉴权保持不变。
- 证据：当前对话；`docs/project-management/items/FEAT-006/item.md`。

### 2026-11-12 17:36 +08:00

- 状态：测试已清理
- 本次更新：删除错误令牌限速及可信代理相关的 3 项测试；精确 token/Cookie 鉴权测试保留。
- 用户影响：测试集不再维护明确不需要的限速能力。
- 证据：`windows/tests/access-control.test.mjs` 4/4 通过；完整后端 564 项中 556 通过、7 项既有失败、1 跳过。
- 生效状态：本次仅修改测试文件，未发布、未重启。

### 2026-11-12 17:45 +08:00

- 状态：已实现，未提交
- 本次更新：删除错误令牌失败计数、429 响应、`Retry-After` 和仅供该限速使用的可信代理接线；保留 query token、Cookie、安全比较和 Cookie 持久化。
- 用户影响：错误或过期令牌始终得到 401；连续输错不会触发额外限速，也不会因公网隧道共用来源而波及正常用户。
- 验证：`request-handler-routing` 与 `access-control` 共 8/8 通过，连续 12 次错误令牌均返回 401；完整后端 564 项中 556 通过、7 项既有失败、1 跳过，失败集合与删除前相同。
- 生效状态：源码和需求表已修改，未发布、未重启；当前运行服务仍使用原版本。

### 2026-11-20 上海 COS 公网接入

- 受控发布 1795107809916-8b5f5414 首次启动成功。正式公网域名的真实浏览器收到上传签名、直传 128 KiB、经媒体接口读取并校验 Mac 原件均成功。这次全程含公网回读共 5.90 秒。
- 同一 Mac 上 Chrome 向真实上海 COS 上传 128 KiB、5 MiB、20 MiB 分别耗时 0.32、4.11、19.14 秒，电脑取回并验证分别 0.30、0.88、4.92 秒。两天过期规则只覆盖临时前缀，手机蜂窝网络表现需以实际使用数据衡量。

## 2026-12-14 20:15 +08:00 · 质量审查（MCP 实测）

- 状态：in_progress
- 本次更新：2026-12-14 MCP 实测 ingress_status 返回 configured=true、running=true，share_link 可生成站内链接；访问控制由 windows/server/http/access-control.mjs 共用。公网图片上传速度未测。旧证据的 windows/server/routes/system-routes.mjs 已迁移至 windows/server/http/system-routes.mjs。
- 用户影响：公网入口运行中、分享链接生成正常；公网大文件上传速度未在本轮复测。
- 证据：work/quality-review-20261214/report.md；work/quality-review-20261214/results-read1.json

### 2026-12-23 删除网页访问令牌拦截

- 状态：已发布（2026-12-23，重启作业 1798018955818-85710，运行版本 feishu-mxzy24ve）
- 用户原话：“吃屎吧这个傻逼逻辑赶紧删掉”。
- 用户影响：普通链接、书签和 PWA 直接打开网页和 API，不再提示“访问令牌无效”，不再要求重开带 token 的完整链接。
- 实现：删除 `windows/server/http/access-control.mjs` 及 `request-handler.mjs` 中的 401 拦截和 Cookie 下发；删除 `/api/share-link` 与分享二维码里的 token；前端不再读取或拼接 token。
- 边界：外部助手 `/mcp/muse` 的 Bearer 接入鉴权保留；删除后公网入口只靠链接地址访问，知道地址的人可以直接进入网页。
- 验证：定向测试 21/21 通过，前端类型检查通过；上线后无 token、无 Cookie 访问本机 `/api/project` 返回 200，公网 `https://codex.negus.us.ci/` 与 `/api/project` 均返回 200。
