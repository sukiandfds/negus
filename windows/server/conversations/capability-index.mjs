import { createHash } from 'node:crypto';

// Collect metadata only during startup, before the first model request. No grant,
// tool handlers, user data or session-specific MCP headers survive registration.
export function generateCapabilityIndex(register) {
  const lines = [];
  const common = [];
  const tips = [];
  const grouped = new Set();
  const server = register({
    describeGroup({ name, web, description }, actions) {
      grouped.add(name);
      lines.push(`${web}｜${description}｜${name} → ${actions.map(a => a.name).join('、')}`);
      for (const action of actions.filter(a => a.common)) {
        const args = { action: action.name, ...action.common };
        if (action.tip) tips.push(action.tip);
        common.push(`${web}｜${action.description}｜text((await tools.mcp__negus__${name}(${JSON.stringify(args)})).content)`);
      }
    },
    describeTool(name, description, plugin) {
      if (grouped.has(name)) return;
      const web = plugin || (name.startsWith('room_') || name === 'publish_group_notice' ? '消息→群聊'
        : name.startsWith('project_') ? '项目'
        : name.startsWith('dot_') ? 'Dot'
        : name === 'request_secret_input' ? '消息→安全输入'
        : name === 'public_source_read' ? '对话→公开链接' : '');
      if (web) lines.push(`${web}｜${description}｜${name}`);
    },
  });
  // This registration never connects to a transport.
  void server.close();
  const body = [
    '网页入口｜用途｜MCP 工具 → action。直接调用 mcp__negus__ 后接工具名，按需读详细手册。已列出的操作无需先搜索工具、入口、手册或实现。',
    '查询结果按原编号核对，直接使用返回的 url。执行与回传分别说明。只在授权范围内读取。',
    ...lines.sort(),
    '以下常用读取已加载。用 functions.exec 时直接执行下列调用，替换参数值。第一步就是业务读取，禁止先查 ALL_TOOLS、读手册、查代码或查本地文件。其他客户端直接用对应 MCP 工具和参数。',
    ...common.sort().reverse(),
    ...tips.sort(),
  ].join('\n');
  const version = createHash('sha256').update(body).digest('hex').slice(0, 16);
  return `Negus 能力索引 ${version}\n${body}`;
}

let current = '';
export function installCapabilityIndex(register) {
  current = generateCapabilityIndex(register);
}
export const capabilityIndex = () => current;
