# 管理 Cloudflare

Cloudflare 使用 Negus 通用 MCP，服务器端连接在所有模型渠道及员工间共用。先用 cloudflare_status 检查，再用 cloudflare_discover 读取官方工具说明，随后用 cloudflare_call 查询或执行用户明确要求的管理操作。尚未连接时引导用户打开设置 → 账号连接 → Cloudflare，不要求用户提交密钥或逐个模型登录。授权权限由 Cloudflare 决定；连接不等于用户批准任意写操作。
