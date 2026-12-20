import { createHash } from 'node:crypto';

// Collect metadata only during startup, before the first model request. No grant,
// tool handlers, user data or session-specific MCP headers survive registration.
export function generateCapabilityIndex(register) {
  const lines = [];
  const signaturesByTool = [];
  const tips = [];
  const server = register({
    describeGroup({ name, web }, signatures, actions) {
      lines.push(`${web} ${name}`);
      signaturesByTool.push(`${web} ${name}→${signatures}`);
      for (const action of actions) if (action.tip) tips.push(action.tip);
    },
    describeTool(name, plugin, parameters) {
      const web = plugin || (name.startsWith('room_') || name === 'publish_group_notice' ? '消息→群聊'
        : name.startsWith('project_') ? '项目'
        : name.startsWith('dot_') ? 'Dot'
        : name === 'request_secret_input' ? '消息→安全输入'
        : name === 'public_source_read' ? '对话→公开链接' : '');
      if (web) lines.push(`${web} ${name}`);
      signaturesByTool.push(web ? `${web} ${parameters}` : parameters);
    },
  });
  // This registration never connects to a transport.
  void server.close();
  const guidance = [
    '直调 mcp__negus。以下按网页入口列出工具。project 用 project_list 的 projectId，thread 用 threadId。',
    '无编号查项目任务，有编号批查；按同条记录分报执行和回传，沿用 url，所问齐即答',
    '新建项目图片成果用 project_image。对话生图→白边→读取，逐步传回执的 file，省略 project。',
    ...tips.sort(),
  ];
  const body = [...guidance, ...lines.sort()].join('\n');
  // Keep the registered signatures in the version source even when the navigation is unchanged.
  const versionSource = [...guidance, ...signaturesByTool.sort()].join('\n');
  const version = createHash('sha256').update(versionSource).digest('hex').slice(0, 16);
  return `Negus 能力索引 ${version}\n${body}`;
}

let current = '';
export function installCapabilityIndex(register) {
  current = generateCapabilityIndex(register);
}
export const capabilityIndex = () => current;
