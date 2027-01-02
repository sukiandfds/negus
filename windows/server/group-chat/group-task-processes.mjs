// processId belongs to the native thread. It is never an OS pid.
const stopError = stopDetail => Object.assign(Error(stopDetail), { stopDetail });

async function terminals(client, threadId) {
  const rows = [];
  const seen = new Set();
  let cursor;
  do {
    if (seen.has(cursor)) throw stopError('终端列表游标重复');
    seen.add(cursor);
    const page = await client.request('thread/backgroundTerminals/list',
      { threadId, cursor, limit: 100 }, { timeoutMs: 2000 });
    rows.push(...page.data);
    cursor = page.nextCursor;
  } while (cursor);
  return rows;
}

export function createGroupTaskProcesses() {
  const commands = new Map();
  const stopping = new Set();
  function observe(taskId, { method, params }) {
    const { item, threadId, turnId } = params;
    if (item?.type !== 'commandExecution' || !item.id) return;
    if (method === 'item/started') {
      if (!commands.has(taskId)) commands.set(taskId, new Map());
      commands.get(taskId).set(item.id, { threadId, turnId, processId: item.processId });
    } else if (method === 'item/completed' && item.exitCode != null) {
      commands.get(taskId)?.delete(item.id);
    }
  }

  async function terminate(task, clientFor) {
    const { threadId, turnId, modelProviderId } = task.runtime || {};
    const tracked = commands.get(task.id);
    if (!threadId || !turnId) {
      if (tracked?.size || !['queued', 'paused'].includes(task.state)) throw stopError('缺少执行线程或轮次');
      return [];
    }
    const client = await clientFor({ modelProviderId });
    const rows = await terminals(client, threadId);
    const targets = rows.filter(row => {
      const item = tracked?.get(row.itemId);
      return item && item.threadId === threadId && item.turnId === turnId
        && row.processId && row.processId === item.processId;
    });
    const results = await Promise.all(targets.map(({ processId }) =>
      client.request('thread/backgroundTerminals/terminate', { threadId, processId }, { timeoutMs: 2000 })));
    if (results.some(result => result?.terminated !== true)) throw stopError('终端未确认退出，请检查文件');
    if (targets.length !== rows.length || targets.length !== (tracked?.size || 0))
      throw stopError('终端与当轮工具记录未完全对应，未处理归属不明的终端');
    return targets.map(row => row.processId);
  }

  async function verify(task, clientFor, matched) {
    if (!task.runtime?.threadId || !task.runtime.turnId) return;
    const client = await clientFor(task.runtime);
    const rows = await terminals(client, task.runtime.threadId);
    if (rows.length) throw stopError('线程仍有运行中的终端，请核对任务进度和文件');
    if ([...(commands.get(task.id)?.values() || [])].some(item => !matched.includes(item.processId)))
      throw stopError('停写期间出现未核实的命令');
  }
  return {
    observe, terminate, verify,
    beginStop: id => stopping.add(id),
    endStop(id) { stopping.delete(id); commands.delete(id); },
    forget(id) { if (!stopping.has(id)) commands.delete(id); },
  };
}
