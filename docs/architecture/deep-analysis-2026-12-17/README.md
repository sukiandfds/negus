# Negus 深度分析文档集（2026-12-17）

按用户要求产出的逐文件、逐文件夹、汇总级分析。

- [01-architecture.md](01-architecture.md) — 总体技术架构
- [02-features.md](02-features.md) — 各功能逻辑与对应代码
- [03-fallback-removal-impact.md](03-fallback-removal-impact.md) — 兜底/兼容逻辑清单与删除影响
- [04-final-summary.md](04-final-summary.md) — 最终汇总
- [MCP_ACCEPTANCE_2026-12-17.md](MCP_ACCEPTANCE_2026-12-17.md) — 用本机 MCP 对 138 项能力的实测验收
- [ISSUES_AND_FIX_RISKS_2026-12-17.md](ISSUES_AND_FIX_RISKS_2026-12-17.md) — 问题代码定位与修改风险

逐文件和逐文件夹的分析快照已从当前版本移除，内容保留在 Git 历史提交 `b270ac0` 中。

生成方式：静态读取每个源文件并提取依赖、导出、路由、环境变量；核心链路与兜底项另行人工核对。未改代码，未运行测试。
