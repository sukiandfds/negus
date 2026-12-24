# 工具链与测试领域

业务功能按[通用 MCP 与功能测试方法](../../operations/MCP功能测试方法.md)实测。助手使用实际身份在真实服务完成操作，读回结果，核对网页入口。旧断言不定义交互或产品设计。

| 路径 | 职责 |
| --- | --- |
| `windows/tests/` | 权限与授权、数据完整性、付费防重、维护互斥和服务回退 |
| `macos/tests/` | 安装与运行安全检查 |
| `ui-feishu/package.json`、`ui-feishu/vite.config.ts` | 前端构建与类型检查 |
| `.github/workflows/ci.yml` | 安装锁定依赖、语法、编码、运行安全、版本和基础检查 |
| `scripts/negus-releases.mjs`、`scripts/negus-supervisor.mjs` | 发布前启动检查、健康检查和回退 |

CI 结果与真实业务验收分开记录。开发环境检查、历史截图和模拟数据均不作为用户可见结果的验收依据。
