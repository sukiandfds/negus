import { AsyncLocalStorage } from "node:async_hooks";
import { isAbsolute } from "node:path";

// A project grant follows the native request, including provider handoffs.
// Never take cwd, tool permissions or sandbox settings from MCP input.
const projectAccess = new AsyncLocalStorage();
export function withProjectAccess(root, run, { expectedTurnId, writable = false } = {}) {
  if (!root || !isAbsolute(root)) throw Object.assign(Error("项目目录不可用"), {statusCode:403});
  return projectAccess.run({root, expectedTurnId, writable}, run);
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
    const sandboxPolicy = scope.writable
      ? { type:"workspaceWrite", writableRoots:[scope.root],
          excludeTmpdirEnvVar:true, excludeSlashTmp:true, networkAccess:false }
      : { type:"readOnly", networkAccess:false };
    return { ...params, cwd:scope.root, approvalPolicy:"never", sandboxPolicy };
  }
  if (method === 'turn/start') return { ...params, ...turnExecutionPolicy, sandboxPolicy: { ...turnExecutionPolicy.sandboxPolicy } };
  if (!['thread/start', 'thread/resume', 'thread/fork'].includes(method)) return params;
  if (scope) {
    const config = { ...params.config, ...backgroundToolConfig };
    for (const name of ["node_repl", "negus_computer", "negus_cloudflare", "negus_image", "negus_plugins"])
      config["mcp_servers." + name + ".enabled"] = false;
    return { ...params, config, cwd:scope.root, sandbox:scope.writable ? "workspace-write" : "read-only", approvalPolicy:"never" };
  }
  return { ...params, ...executionPolicy };
}

export const backgroundToolConfig = {
  'mcp_servers.negus_handoffs': { enabled: false, command: process.execPath },
  'mcp_servers.negus_tasks': { enabled: false, command: process.execPath },
};
