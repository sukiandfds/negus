// Bind a real task source to the shared MCP transport.
export function createTaskTools({ runtimeMcp, namespace, identity, invoke, groupNotices = false }) {
  const scopes = new Map();
  return {
    config(scope, reportProgress) {
      if (!runtimeMcp) return {};
      let binding = scopes.get(scope);
      if (!binding) {
        binding = { scope, key: namespace + ':' + scope };
        scopes.set(scope, binding);
      }
      return runtimeMcp.config(binding.key, () => identity(binding.scope), {
        ...(reportProgress && { reportProgress }),
        allowsHandoff: name => name !== 'publish_group_notice' || groupNotices,
        handoff: input => invoke(binding.scope, input),
      });
    },
    release(scope) {
      const binding = scopes.get(scope);
      if (binding) runtimeMcp.release(binding.key);
      scopes.delete(scope);
    },
    bind(pending, actual) {
      if (!runtimeMcp) return;
      const binding = scopes.get(pending);
      if (!binding || scopes.has(actual)) throw Error('来源能力绑定失败');
      scopes.delete(pending);
      binding.scope = actual;
      scopes.set(actual, binding);
    },
    close() { for (const scope of scopes.keys()) this.release(scope); },
  };
}

export function employeeProgress(kernel, task, employee, notify) {
  // Share concurrent retries within this MCP lease. The queue key survives reattachment.
  const deliveries = new Map();
  return async ({ requestId, text }) => {
    const current = kernel.get(task.id);
    if (current?.state !== 'running' || current.cancelRequested || current.agentId !== employee.id)
      throw Object.assign(Error('员工任务当前不在运行'), { statusCode: 409 });
    await kernel.recordProgress(task.id, { id: requestId, text, actor: { id: employee.id, name: employee.name } });
    if (!current.source?.threadId) return { recorded: true, reported: false };
    if (!deliveries.has(requestId)) {
      deliveries.set(requestId, notify(requestId, text).catch(error => {
        deliveries.delete(requestId);
        throw error;
      }));
    }
    await deliveries.get(requestId);
    return { recorded: true, reported: true };
  };
}
