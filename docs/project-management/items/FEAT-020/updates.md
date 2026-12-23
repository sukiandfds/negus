# FEAT-020 更新记录

### 2026-11-11 纳入需求表

- 状态：retired
- 本次更新：把已替代的内测入口功能纳入项目条目，避免它继续以“现行功能”出现在其他索引中。
- 用户影响：需求表明确现在只保留原分享入口，不再开发第二套内测入口。
- 证据：`docs/negus-knowledge/features/feature-records/FEAT-020-beta-access-entry.md`。

## 2026-12-14 20:15 +08:00 · 质量审查（MCP 实测）

- 状态：retired
- 本次更新：2026-12-14 MCP 实测 share_link 返回站内 /?thread=… 链接；旧“内测入口”已删除，访问控制仍在 windows/server/http/access-control.mjs。
- 用户影响：共享链接可用，无新增开发。
- 证据：work/quality-review-20261214/report.md

### 2026-12-23 分享链接不再附加访问令牌

- 用户原话：“吃屎吧这个傻逼逻辑赶紧删掉”。
- 本次更新：分享弹窗直接使用当前地址生成链接和二维码，去掉 token 参数；删除 `/api/share-link` 与网页访问鉴权模块，详见 [FEAT-006](../FEAT-006/updates.md)。
