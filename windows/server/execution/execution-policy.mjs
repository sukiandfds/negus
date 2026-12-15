import { AsyncLocalStorage } from "node:async_hooks";
import { isAbsolute } from "node:path";

// Project scope follows the native request, including provider handoffs.
// Never take cwd or sandbox settings from MCP input.
const projectAccess = new AsyncLocalStorage();
const projectMcpConfigs = new WeakSet();
export function allowProjectMcp(config) {
  const endpoint = config?.["mcp_servers.negus"];
  if (endpoint) projectMcpConfigs.add(endpoint);
  return config;
}
export function withProjectAccess(root, run, { expectedTurnId } = {}) {
  if (!root || !isAbsolute(root)) throw Object.assign(Error("项目目录不可用"), {statusCode:403});
  return projectAccess.run({root, expectedTurnId}, run);
}

// The shared transport outlives the request that first starts it.
export const initializeTransport = start => projectAccess.exit(start);
export const isProjectScopedExecution = () => !!projectAccess.getStore();

export const executionPolicy = Object.freeze({ sandbox: "danger-full-access", approvalPolicy: "never" });
export const turnExecutionPolicy = Object.freeze({ sandboxPolicy: Object.freeze({ type: "dangerFullAccess" }), approvalPolicy: "never" });

export function executionParams(method, params) {
  const scope = projectAccess.getStore();
  if (scope && method === "turn/steer" && (!scope.expectedTurnId || params.expectedTurnId !== scope.expectedTurnId))
    throw Object.assign(Error("当前轮次已更换，请重新发送"), {statusCode:409});
  if (scope && method === "turn/start") {
    return { ...params, cwd:scope.root, approvalPolicy:"never",
      sandboxPolicy:{ type:"workspaceWrite", writableRoots:[scope.root],
        excludeTmpdirEnvVar:true, excludeSlashTmp:true, networkAccess:false } };
  }
  if (method === 'turn/start') return { ...params, ...turnExecutionPolicy, sandboxPolicy: { ...turnExecutionPolicy.sandboxPolicy } };
  if (!['thread/start', 'thread/resume', 'thread/fork'].includes(method)) return params;
  const config = scope || params.config?.["mcp_servers.negus"]
    ? { ...params.config, ...backgroundToolConfig }
    : params.config;
  if (scope) {
    if (config["mcp_servers.negus"] && !projectMcpConfigs.has(config["mcp_servers.negus"]))
      config["mcp_servers.negus"] = { ...config["mcp_servers.negus"], enabled: false, required: false };
    config["mcp_servers.node_repl"] = disabledMcpServer();
    return { ...params, config, cwd:scope.root, sandbox:"workspace-write", approvalPolicy:"never" };
  }
  return { ...params, ...(config && { config }), ...executionPolicy };
}

const disabledMcpServer = () => ({ enabled: false, required: false, command: process.execPath });
// Older provider profiles may still have these registrations after an update.
export const backgroundToolConfig = Object.fromEntries(
  ['negus_handoffs', 'negus_tasks', 'negus_computer', 'negus_cloudflare', 'negus_image', 'negus_plugins']
    .map(name => ['mcp_servers.' + name, disabledMcpServer()]),
);
