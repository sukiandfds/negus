import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import TOML from '@iarna/toml';

function desktopHome({ codexHome, projectRoot, homeDir = os.homedir(), env = process.env }) {
  const explicit = codexHome || env.NEGUS_DESKTOP_CODEX_HOME;
  if (explicit) return explicit;
  const desktop = path.join(homeDir, '.codex');
  if (!env.CODEX_HOME) return desktop;
  // Only this installation's generated model channel homes refer back to the
  // host desktop. Custom homes and release/test installations stay isolated.
  const installRoot = env.NEGUS_INSTALL_ROOT && path.resolve(env.NEGUS_INSTALL_ROOT);
  const models = installRoot && path.join(installRoot, 'runtime', 'model-providers');
  const home = path.resolve(env.CODEX_HOME);
  const parts = models && path.relative(models, home).split(path.sep);
  return projectRoot && path.resolve(projectRoot) === installRoot && parts?.length === 2
    && parts[0] !== '..' && !path.isAbsolute(parts[0]) && parts[1] === 'codex-home' ? desktop : home;
}

async function existsInside(home, file) {
  try {
    const resolved = await fs.realpath(file);
    const relative = path.relative(home, resolved);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative))
      throw Error('调度文件指向所选目录之外');
    return true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    // A dangling link at the current file is an error, rather than permission
    // to resurrect a historical database.
    return fs.lstat(file).then(() => { throw error; }, missing => {
      if (missing.code !== 'ENOENT') throw missing;
      return false;
    });
  }
}

async function schedulerDatabase(home) {
  const dir = path.join(home, 'sqlite');
  if (!await existsInside(home, dir)) return;
  for (const name of ['codex.db', 'codex-dev.db']) {
    const file = path.join(dir, name);
    if (await existsInside(home, file)) return file;
  }
}

// Read scheduler records only; never schedule or execute work.
export async function readDesktopAutomations(options = {}) {
  const selected = path.resolve(desktopHome(options));
  const codexHome = await fs.realpath(selected).catch(() => selected);
  const warnings = [];
  const entries = new Map();
  let db;
  try {
    const file = await schedulerDatabase(codexHome);
    if (!file) throw Error('调度数据库缺失');
    const { DatabaseSync } = await import('node:sqlite');
    db = new DatabaseSync(file, { readOnly: true });
    db.exec('PRAGMA query_only = ON; PRAGMA busy_timeout = 1000;');
    for (const row of db.prepare('SELECT id, name, status, rrule, next_run_at, last_run_at, kind, target_thread_id, notification_policy FROM automations').all()) {
      entries.set(row.id, { id: row.id, name: row.name, status: row.status, schedule: row.rrule, kind: row.kind,
        nextRunAt: row.next_run_at, lastRunAt: row.last_run_at, threadId: row.target_thread_id,
        notificationPolicy: row.notification_policy, source: 'Codex 自动化', runs: [] });
    }
    try {
      const query = db.prepare('SELECT thread_id, status, created_at, updated_at FROM automation_runs WHERE automation_id = ? ORDER BY created_at DESC LIMIT 5');
      for (const item of entries.values()) item.runs = query.all(item.id).map((run) => ({ threadId: run.thread_id, status: run.status, createdAt: run.created_at, updatedAt: run.updated_at }));
    } catch { warnings.push('执行记录读取失败，配置列表仍可查看。'); }
  } catch { warnings.push('调度数据库暂不可读；下次执行时间和执行记录可能缺失。'); }
  finally { db?.close(); }
  try {
    const dir = path.join(codexHome, 'automations');
    const directories = await existsInside(codexHome, dir) ? await fs.readdir(dir, { withFileTypes: true }) : [];
    for (const directory of directories.filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())) {
      try {
        const file = path.join(dir, directory.name, 'automation.toml');
        if (!await existsInside(codexHome, file)) throw Error('自动化配置缺失');
        const row = TOML.parse(await fs.readFile(file, 'utf8'));
        const id = String(row.id || directory.name);
        const existing = entries.get(id);
        if (!existing) entries.set(id, { id, name: row.name || id, status: row.status || 'UNKNOWN', schedule: row.rrule || '', kind: row.kind || 'cron',
          threadId: row.target_thread_id || null, notificationPolicy: row.notification_policy || null,
          nextRunAt: null, lastRunAt: null, source: 'Codex 自动化配置', runs: [] });
        else if (existing.status !== row.status || existing.schedule !== row.rrule) existing.warning = '调度记录与配置不一致，请在 Codex 中核对。';
      } catch {
        const warning = '部分自动化配置读取失败。';
        if (!warnings.includes(warning)) warnings.push(warning);
      }
    }
  } catch (error) { if (error.code !== 'ENOENT') warnings.push('自动化配置目录读取失败。'); }
  return { items: [...entries.values()].sort((a, b) => Number(b.status === 'ACTIVE') - Number(a.status === 'ACTIVE') || a.name.localeCompare(b.name)),
    checkedAt: Date.now(), warnings, coverage: '本机 Codex 自动化；不含系统计划任务、其他设备或外部服务。' };
}

export function scopeDesktopAutomations(snapshot, threadIds, threadId) {
  return { ...snapshot, items: snapshot.items
    .filter(item => threadIds.has(item.threadId) && (!threadId || item.threadId === threadId))
    .map(item => ({ ...item, runs: (item.runs || []).map(({ threadId, ...run }) =>
      threadIds.has(threadId) ? { ...run, threadId } : run) })) };
}

export function createDesktopAutomationReader(options) {
  let pending;
  let cached;
  return async () => {
    if (cached && Date.now() - cached.checkedAt < 5000) return cached;
    if (!pending) pending = readDesktopAutomations(options).then((result) => (cached = result)).finally(() => { pending = null; });
    return pending;
  };
}
