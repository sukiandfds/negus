const requireReview = (manifest,scope) => {
  if (manifest.risk === 'low' && scope.files.some(f=> /^(scripts\/negus-|ui-feishu\/shared\/|windows\/server\/(http\/maintenance-gate|request-handler|execution-tracker|background-tasks\/|tasks\/|main\.mjs|execution-policy\.mjs))/u.test(f))) throw Error('整包含共用入口，须独立审核');
  if (manifest.target === 'frontend' && scope.files.some(f => /^(windows\/(server|scripts)\/|scripts\/|employees\/|(?:package(?:-lock)?\.json|pnpm-lock\.yaml)$)/u.test(f))) throw Error('整包含后端文件，须按后端范围核对');
};
export function review(manifest, task, tasks, scope) {
  if (manifest && manifest.head !== scope.head) throw Error('整包源码标识已变化，请重新核对 node scripts/negus-release-request.mjs scope 返回的完整 head、version 和 files');
  if (!manifest || manifest.version !== scope.version || !Array.isArray(manifest.files) ||
      JSON.stringify([...manifest.files].sort()) !== JSON.stringify(scope.files) || !manifest.evidence?.trim() ||
      manifest.pending !== false || !['frontend','backend'].includes(manifest.target)) throw Error('整包版本、文件清单、定向验收或待审状态不符');
  requireReview(manifest,scope);
  if (manifest.risk === 'independent') {
    const reviewer = tasks.find(t=>t.id === manifest.reviewTaskId);
    if (!reviewer?.agentId || reviewer.agentId === task.agentId || reviewer.state !== 'completed' ||
        !reviewer.result?.split(/\r?\n/u).some(line=>line.trim() === '发布审核通过 '+scope.version)) throw Error('缺少对应完整版本的独立审核通过记录');
  } else if (manifest.risk !== 'low') throw Error('核心、共用或反复问题须独立审核');
}

const ended = new Set(['completed','interrupted','failed']);

export function requestsBlocker(requests, states) {
  const batch = requests.map(request => states.get(request.taskId));
  if (batch.includes(undefined)) return '申请对应的原任务账本缺失';
  if (!batch.every(state => ended.has(state))) return '等待发起任务结束';
  if (!batch.every(state => state === 'completed')) return '发起任务中断或失败，需核对';
  return '';
}
