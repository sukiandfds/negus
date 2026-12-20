import { readJson, sendJson } from '../http/request-utils.mjs';
import { z } from 'zod';

export function latencyRoutes(ledger, registry) {
  const employees = () => registry?.list?.().map(({ id,name }) => ({ id,name })) || [];
  return async (request, response, url) => {
    if (url.pathname !== '/api/ops/latency' && url.pathname !== '/api/ops/latency/receipt') return false;
    response.setHeader('Cache-Control','no-store');
    if (request.method === 'GET' && url.pathname === '/api/ops/latency') {
      const p = url.searchParams;
      sendJson(response, await ledger.query({
        employee:p.get('employee'), thread:p.get('thread'), submission:p.get('submission'), from:p.get('from'), to:p.get('to'),
        limit:p.get('limit'), alertsOnly:p.get('alerts') === '1', openOnly:p.get('open') === '1', summary:p.get('summary') === '1',
      }, { all:true, employees:employees(), actor:'user', source:'web' }));
    } else if (request.method === 'POST' && url.pathname.endsWith('/receipt')) {
      ledger.receipt((await readJson(request, 24 * 1024))?.receipts);
      response.writeHead(204);
      response.end();
    } else sendJson(response,{ error:'此入口不支持该请求方式' },405);
    return true;
  };
}

export function registerLatencyTools({ deps, register, id, archived }) {
  if (!deps.latency) return;
  register('assistant_latency_list','按会话或员工、时间查询 Negus 内部分段耗时和运营提醒；缺少的阶段返回空值。', {
    employee:id.optional(), thread:id.optional(), submission:id.optional(), from:z.iso.datetime({offset:true}).optional(),
    to:z.iso.datetime({offset:true}).optional(), alertsOnly:z.boolean().optional(), openOnly:z.boolean().optional(), summary:z.boolean().optional(), limit:z.int().min(1).max(100).optional(),
  }, async (args, _, projects, ctx) => {
    const threads = new Set(ctx.threadIds);
    const authorized = new Set();
    for (const p of projects) {
      for (const c of p.conversations || []) if (c.threadId) threads.add(c.threadId);
      for (const employee of [p.employeeId, ...(p.agentIds || []), ...(p.memberEmployeeIds || [])])
        if (employee) authorized.add(employee);
    }
    if (!args.thread || !threads.has(args.thread)) {
      let listing;
      const archivedSessions = () => (listing ??= deps.conversations.listSessions('all',true));
      const inScope = await Promise.all(projects.filter(p => !args.employee || !p.employeeId ||
        p.employeeId.toLowerCase().includes(args.employee.toLowerCase()) || p.name?.toLowerCase().includes(args.employee.toLowerCase()))
        .map(p=>archived(p,archivedSessions)));
      for (const row of inScope.flat()) if (row.threadId) threads.add(row.threadId);
    }
    const employees = deps.latencyRegistry.list().filter(e => authorized.has(e.id) || threads.has(e.mainThreadId));
    return deps.latency.query(args,{ employees, threads, actor:ctx.actor, source:'mcp' });
  },true);
}
