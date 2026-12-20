# RESEARCH-002 更新记录

### 2026-08-03

- 状态：completed
- 本次更新：完成核心运行链路、单人会话读写、实时事件恢复、核心模块调用方、测试覆盖和项目数据源差异调研。
- 用户影响：后续开发和审计可以按 RESEARCH-002 定位当前源码事实，不需要重新从聊天记录还原调用关系。
- 产品基线：5f817f0143368c98619011f0b1eaf050baf0efea
- 文档：docs/negus-knowledge/research/RUNTIME_CALL_GRAPH_AND_PROJECT_DATA_RESEARCH_2026-08-03.md
- 项目管理同步：新增 RESEARCH-002 条目并加入 docs/project-management/INDEX.md。
- docs_commit：2969534d66d0cc341f3022fae62aa170873c6966
- sync_status：synced

## 2026-12-14 20:15 +08:00 · 质量审查（MCP 实测）

- 状态：completed
- 本次更新：2026-12-14 质量审查：调研文档在档；原涉及文件中的 web-ui/* 与旧 server 根路径已失效，更新为现行 windows/server 与 ui-feishu/shared 路径。
- 用户影响：无功能变化；涉及文件已对齐现结构。
- 证据：work/quality-review-20261214/report.md
