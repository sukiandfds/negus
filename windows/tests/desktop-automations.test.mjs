import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { readDesktopAutomations } from '../server/desktop/desktop-automations.mjs';

const schema = 'CREATE TABLE automations(id TEXT,name TEXT,status TEXT,rrule TEXT,next_run_at INTEGER,last_run_at INTEGER,kind TEXT,target_thread_id TEXT,notification_policy TEXT); CREATE TABLE automation_runs(thread_id TEXT,automation_id TEXT,status TEXT,created_at INTEGER,updated_at INTEGER);';
async function database(home, name, rows = '') {
  await mkdir(path.join(home, 'sqlite'), { recursive: true });
  const db = new DatabaseSync(path.join(home, 'sqlite', name));
  try { db.exec(schema + rows); } finally { db.close(); }
}

test('desktop selects the current database even when empty, and honors explicit isolation', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'negus-desktop-home-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const desktop = path.join(root, '.codex');
  const install = path.join(root, 'install');
  const managed = path.join(install, 'runtime/model-providers/ccswitch_fixture/codex-home');
  const custom = path.join(root, 'isolated');
  await database(desktop, 'codex.db');
  await database(desktop, 'codex-dev.db', "INSERT INTO automations(id,name,status) VALUES('old','Historical','ACTIVE');");
  const options = { projectRoot: install, homeDir: root, env: { NEGUS_INSTALL_ROOT: install, CODEX_HOME: managed } };
  const actual = await readDesktopAutomations(options);
  assert.deepEqual(actual.items, []);
  assert.deepEqual(actual.warnings, []);
  assert.notDeepEqual((await readDesktopAutomations({ ...options, codexHome: custom })).warnings, []);
  assert.notDeepEqual((await readDesktopAutomations({ ...options, env: { ...options.env, NEGUS_DESKTOP_CODEX_HOME: custom } })).warnings, []);
  assert.notDeepEqual((await readDesktopAutomations({ ...options, env: { ...options.env, CODEX_HOME: custom } })).warnings, []);
  assert.notDeepEqual((await readDesktopAutomations({ ...options, projectRoot: custom })).warnings, []);
  await rm(path.join(desktop, 'sqlite', 'codex.db'));
  assert.equal((await readDesktopAutomations(options)).items[0].id, 'old');
  await writeFile(path.join(desktop, 'sqlite', 'codex.db'), 'invalid database');
  const corrupt = await readDesktopAutomations(options);
  assert.deepEqual(corrupt.items, []);
  assert.ok(corrupt.warnings.length);
});

test('scheduler database is read-only, file-only tasks are included, secret prompts excluded', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'negus-automation-test-'));
  try {
    await mkdir(path.join(root, 'sqlite'));
    await mkdir(path.join(root, 'automations', 'file-only'), { recursive: true });
    await writeFile(path.join(root, 'automations', 'file-only', 'automation.toml'), 'id="file-only"\nname="配置任务"\nstatus="PAUSED"\nrrule="FREQ=DAILY"\nprompt="SECRET"');
    const db = new DatabaseSync(path.join(root, 'sqlite', 'codex-dev.db'));
    db.exec("CREATE TABLE automations(id TEXT,name TEXT,status TEXT,rrule TEXT,next_run_at INTEGER,last_run_at INTEGER,kind TEXT,target_thread_id TEXT,notification_policy TEXT); CREATE TABLE automation_runs(thread_id TEXT,automation_id TEXT,status TEXT,created_at INTEGER,updated_at INTEGER); INSERT INTO automations VALUES('task','真实任务','ACTIVE','FREQ=DAILY',1000,500,'cron','thread','failed_runs_only'); INSERT INTO automation_runs VALUES('run','task','FAILED',100,200);");
    const data = await readDesktopAutomations({ codexHome: root });
    assert.equal(data.items.length, 2);
    assert.equal(data.items[0].nextRunAt, 1000);
    assert.equal(data.items[0].runs[0].status, 'FAILED');
    assert.deepEqual(data.warnings, []);
    assert.ok(!JSON.stringify(data).includes('SECRET'));
    assert.equal(db.prepare('SELECT count(*) AS n FROM automations').get().n, 1);
    db.close();
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('unreadable data is not represented as a verified empty task list', async () => {
  const result = await readDesktopAutomations({ codexHome: path.join(os.tmpdir(), 'negus-no-such-automation-source') });
  assert.deepEqual(result.items, []);
  assert.ok(result.warnings.length > 0);
});
