import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createEmployeeGrowthStore } from '../server/employee-growth/employee-growth-store.mjs';
import { createEmployeeGrowthService } from '../server/employee-growth/employee-growth-service.mjs';
import { createEmployeeGrowthRoutes } from '../server/employee-growth/routes.mjs';
import { createEmployeeRoutes } from '../server/employees/employee-routes.mjs';
import { createEmployeeRuntimeService } from '../server/employees/employee-runtime-service.mjs';
import { externalAccess } from '../server/external-assistant/access.mjs';
import { externalRoutes } from '../server/external-assistant/routes.mjs';
import { sendJson } from '../server/http/request-utils.mjs';

test('employee queries distinguish a visible project mismatch from a blind lookup', async t => {
  const projectRoot = await mkdtemp(path.join(os.tmpdir(), 'negus-mcp-employee-'));
  const close = [() => rm(projectRoot, { recursive: true, force: true })];
  t.after(async () => { for (const cleanup of close.reverse()) await cleanup(); });
  const staff = new Map(['alpha', 'beta', 'private'].map(id => [id, {
    id, name: 'Fixture ' + id, mainThreadId: 'thread-' + id, modificationConfirmed: id === 'beta',
  }]));
  const registry = {
    get: id => staff.get(id),
    require: id => { assert.ok(staff.has(id)); return staff.get(id); },
    list: () => [...staff.values()],
  };
  const employeeRuntime = createEmployeeRuntimeService({ projectRoot, registry, conversationStore: {},
    client: { subscribe: () => () => {}, request: () => assert.fail('Employee status should read local state') } });
  close.push(() => employeeRuntime.close());
  const store = await createEmployeeGrowthStore({ stateFile: path.join(projectRoot, 'growth.json'), registry });
  close.push(() => store.close());
  for (const id of staff.keys()) await store.addFact(id, { text: 'Fixture fact for ' + id });
  const employeeGrowth = createEmployeeGrowthService({ registry, store });
  const directory = { list: async () => ({
    projects: [...staff.keys()].map(employeeId => ({ projectId: 'project-' + employeeId, employeeId, conversations: [] })),
  }) };
  const access = externalAccess(projectRoot);
  await access.grant(0, ['project-alpha', 'project-beta'], new Set(['project-alpha', 'project-beta', 'project-private']),
    false, 'employee-fixture', 'read');
  const { secret } = await access.issue(1, 'employee-fixture');
  const external = externalRoutes({ projectRoot, directory, employeeRuntime, employeeGrowth, conversations: {} });
  const statusRoute = createEmployeeRoutes({ employeeRuntime });
  const growthRoute = createEmployeeGrowthRoutes({ growth: employeeGrowth });
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/mcp/muse') await external.mcp(req, res, url);
      else if (!await statusRoute(req, res, url) && !await growthRoute(req, res, url)) sendJson(res, {}, 404);
    } catch (error) { sendJson(res, { error: error.message }, error.statusCode || 500); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  close.push(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = 'http://127.0.0.1:' + server.address().port;
  const client = new Client({ name: 'employee-project-fixture', version: '1' });
  close.push(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp/muse'), {
    requestInit: { headers: { authorization: 'Bearer ' + secret } },
  }));
  for (const [name, route] of [['employee_status', '/api/employee/status'], ['employee_growth_get', '/api/employee-growth']]) {
    await t.test(name, async () => {
      const call = async (project, employee) => {
        const response = await client.callTool({ name, arguments: { project, employee } });
        const { callId, ...data } = JSON.parse(response.content[0].text);
        assert.ok(callId);
        return { isError: Boolean(response.isError), ...data };
      };
      for (const id of ['alpha', 'beta']) {
        const result = await call('project-' + id, id);
        assert.equal(result.isError, false);
        const response = await fetch(base + route + '?employeeId=' + id);
        assert.equal(response.status, 200);
        const page = await response.json();
        if (name === 'employee_status') {
          assert.equal(result.employee.id, id);
          assert.equal(result.threadId, 'thread-' + id);
          assert.equal(result.threadId, page.threadId);
          assert.equal(result.modificationConfirmed, page.modificationConfirmed);
          assert.equal(result.status.active, page.status.active);
        } else {
          assert.equal(result.employeeId, id);
          assert.equal(result.facts[0].text, 'Fixture fact for ' + id);
          assert.deepEqual(result.facts, page.facts);
          assert.deepEqual(result.proposals, page.proposals);
        }
      }
      const blind = { isError: true, error: '当前项目未授权此对象' };
      assert.deepEqual(await call('project-alpha', 'private'), blind);
      assert.deepEqual(await call('project-alpha', 'missing'), blind);
      assert.deepEqual(await call('project-private', 'beta'), blind);
      assert.deepEqual(await call('project-alpha', 'beta'), {
        isError: true, error: '此员工属于另一已授权项目，请用 employee_list 核对项目与员工编号。',
      });
    });
  }
});
