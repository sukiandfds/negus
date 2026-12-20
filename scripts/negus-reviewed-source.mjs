// Only a manifest bound to the live build and backend may describe the running sources.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream, constants} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {root, sourceRoot, runtime, readJson, config, http, alive, maintenanceKey} from './negus-service-common.mjs';

const exec = promisify(execFile);
const git = async (...args) => (await exec('git',args,{cwd:sourceRoot,maxBuffer:64*1024*1024})).stdout;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const sorted = xs => [...xs].sort();
// Only packaged sources belong to a standalone build. Runtime and work directories stay local.
async function installSources() {
  if (sourceRoot !== root) throw Error('发布来源须为当前安装目录');
  if (await fs.lstat(path.join(root, '.git')).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  })) {
    if ((await git('rev-parse','--show-toplevel')).trim() !== root ||
        !['main', 'develop'].includes((await git('branch','--show-current')).trim())) throw Error('发布须在完整 main 或 develop 工作区执行');
    const files = await git('ls-files','-co','--exclude-standard','-z');
    return { head: (await git('rev-parse','HEAD')).trim(), names: files.split('\0').filter(Boolean) };
  }
  const patterns = ['package.json', 'pnpm-*.yaml', 'scripts/**', 'negus-plugins/**', 'windows/**', 'employees/*/{employee.json,system-prompt.md}', 'ui-feishu/**'];
  const exclude = ['**/node_modules', 'ui-feishu/dist', '**/*.tsbuildinfo'];
  const names = [];
  for await (const entry of fs.glob(patterns, { cwd: root, exclude, withFileTypes: true })) {
    if (!entry.isDirectory()) names.push(path.relative(root, path.join(entry.parentPath, entry.name)));
  }
  return { names };
}

export async function sourceInventory(copyTo) {
  const { head, names } = await installSources();
  const files=Object.create(null);
  const ordered = sorted(new Set(names));
  const snapshot = async name => {
    let file=path.join(root,name);
    const st=await fs.lstat(file).catch(e=>{if(e.code!=='ENOENT') throw e;});
    if(!st) return;
    if(st.isSymbolicLink() || !st.isFile() || await fs.realpath(file)!==file) throw Error('源码包含链接或特殊文件，需核对：'+name);
    if(copyTo) {
      const dest=path.join(copyTo,name);
      await fs.mkdir(path.dirname(dest),{recursive:true});
      await fs.copyFile(file,dest,constants.COPYFILE_FICLONE);
      file=dest; // hash the bytes the builder will actually read
    }
    const h=createHash('sha256');
    for await(const bytes of createReadStream(file)) h.update(bytes);
    return (st.mode & 0o111 ? 'x:' : 'f:')+h.digest('hex');
  };
  // Keep the manifest deterministic and drain all writes before cleanup on failure.
  const batchSize = 16;
  for (let i = 0; i < ordered.length; i += batchSize) {
    const batch = ordered.slice(i, i + batchSize);
    const results = await Promise.allSettled(batch.map(snapshot));
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') throw result.reason;
      if (result.value) files[batch[index]] = result.value;
    }
  }
  return sourceManifest(head, files);
}

export function sourceManifest(commit, files) {
  const digest = hash(files);
  return { head: commit ? commit + '+' + digest : digest, files };
}
// During launch the candidate is live before it replaces the active manifest.
export async function liveRelease(cfg, candidate) {
  const active = candidate || (await readJson(path.join(runtime, 'negus-release-state.json')))?.active;
  const [owner, probe] = await Promise.all([
    http(cfg, '/api/maintenance', { key: await maintenanceKey() }),
    http(cfg, '/api/version'),
  ]);
  if (!active?.id || !active.entryScript || active.entryScript !== cfg.state?.entryScript ||
      owner.status !== 200 || owner.body?.root !== root || owner.body.pid !== cfg.state.pid || !alive(cfg.state.pid))
    throw Error('当前后端进程与活动快照不符');
  if (probe.status !== 200 || !probe.body?.buildId) throw Error('运行版本读取失败：HTTP ' + probe.status);
  return { active, buildId: probe.body.buildId };
}

export async function runningSource() {
  const { active, buildId } = await liveRelease(await config());
  const inventory = await publishedSource(active, buildId);
  if(!inventory?.files || !inventory.head) throw Error('运行版本 '+active.id+' / '+buildId+' 缺少匹配的源码清单；须经受控整包重建建立基线');
  return {releaseId:active.id,buildId,inventory};
}
export async function publishedSource(active, buildId) {
  if (!active?.directory || !buildId) return null;
  const history = await readJson(path.join(runtime, 'frontend-release.json'));
  if (history?.backendId === active.id) {
    if (history.state === 'published' && history.version?.buildId === buildId && history.source) return history.source;
    if (history.state === 'rolled-back' && history.actual?.buildId === buildId && history.restoredSource) return history.restoredSource;
  }
  const bundled = await readJson(path.join(active.directory, 'ui-feishu/dist/version.json'));
  if (bundled?.buildId !== buildId) return null;
  return (await readJson(path.join(active.directory, 'release.json')))?.source;
}

function changedFiles(previous, next) {
  return sorted(new Set([...Object.keys(previous), ...Object.keys(next)]))
    .filter(file => previous[file] !== next[file]);
}

export function releaseChanges(buildId, previous, next) {
  if (!previous?.files || !next?.files) return null;
  const changes = { baselineBuildId: buildId, added: [], modified: [], deleted: [] };
  for (const file of changedFiles(previous.files, next.files)) {
    if (!Object.hasOwn(previous.files, file)) changes.added.push(file);
    else if (!Object.hasOwn(next.files, file)) changes.deleted.push(file);
    else changes.modified.push(file);
  }
  return changes;
}

export const sourceVersion=(baseline,source)=>hash([baseline,source.head,source.files]);
export async function reviewedScope(copyTo) {
  const baseline=await runningSource(), source=await sourceInventory(copyTo);
  const files = changedFiles(baseline.inventory.files, source.files);
  const live={releaseId:baseline.releaseId,buildId:baseline.buildId};
  return {source,scope:{head:source.head,files,baseline:live,version:sourceVersion(live,source)}};
}
export async function withSourceSnapshot(build, review, deferCleanup = false) {
  await fs.mkdir(runtime, { recursive: true });
  const dir = await fs.mkdtemp(path.join(runtime, 'reviewed-src-'));
  try {
    const { source, scope } = review ? await reviewedScope(dir) : { source: await sourceInventory(dir) };
    if (review && scope.version !== review.version) {
      throw Object.assign(Error('固定源码与审核版本不同，重新核对整包'), { deferred: true });
    }
    await copyDependencies(dir);
    return await build(dir, source, scope?.baseline);
  } finally {
    // Only a detached frontend worker can outlive the receipt. Its private copy is no longer in use.
    const cleanup = fs.rm(dir, { recursive: true, force: true });
    if (deferCleanup) void cleanup.catch(error => console.warn("临时构建目录清理失败", error.message));
    else await cleanup;
  }
}
export function withReviewedSource(version, build) {
  return withSourceSnapshot(build, { version });
}
async function copyDependencies(dir) {
  // Vite writes to the snapshot's own cache. Never link it to the live installation.
  await copyInstalledModules(root, dir);
  await copyInstalledModules(path.join(root, 'ui-feishu'), path.join(dir, 'ui-feishu'));
}

export async function copyInstalledModules(from, to) {
  const src = path.join(from, 'node_modules'), dest = path.join(to, 'node_modules');
  if (process.platform === 'darwin') {
    // Copy-on-write on APFS. -P preserves pnpm's relative symlinks.
    await fs.mkdir(to, { recursive: true });
    await exec('/bin/cp', ['-cRP', src, dest]);
  } else {
    await fs.cp(src, dest, { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
  }
}
