export function validateManifest(manifest, scope) {
  if (manifest && manifest.head !== scope.head) throw Error('整包源码标识已变化，请重新核对 node scripts/negus-release-request.mjs scope 返回的完整 head、version 和 files');
  if (!manifest || manifest.version !== scope.version || !Array.isArray(manifest.files) ||
      JSON.stringify([...manifest.files].sort()) !== JSON.stringify(scope.files) || !manifest.evidence?.trim() ||
      manifest.pending !== false || !['frontend','backend'].includes(manifest.target)) throw Error('整包版本、文件清单、定向验收或待审状态不符');
  if (manifest.target === 'frontend' && scope.files.some(f => /^(windows\/(server|scripts)\/|scripts\/|employees\/|(?:package(?:-lock)?\.json|pnpm-lock\.yaml)$)/u.test(f))) throw Error('整包含后端文件，须按后端范围核对');
}

const ended = new Set(['completed','interrupted','failed']);

export function requestsBlocker(requests, states) {
  const batch = requests.map(request => states.get(request.taskId));
  if (batch.includes(undefined)) return '申请对应的原任务账本缺失';
  if (!batch.every(state => ended.has(state))) return '等待发起任务结束';
  if (!batch.every(state => state === 'completed')) return '发起任务中断或失败，需核对';
  return '';
}
