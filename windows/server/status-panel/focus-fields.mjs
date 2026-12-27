// Project legacy records and cached snapshots without migrating the stored goal.
const clauses = text => (text || '').split(/[。；;\n]+/).map(s => s.trim()).filter(Boolean);
const boundary = /[≤≥<>]|必须|仅|限于|禁止|不得|不超过|不低于|不高于|不少于|至少|最多|至多|只(?:能|作|供|用|允许|改|在|让)|不要|无需|不允许|以内|上限|下限|不显示|不改变|不修改|不使用|不依赖|不动|不改|不可|不准|不能使用|不上传|不联网|不发布|不重启|不提交|不含|保留原有|限定|限用|须在|截至|截止/;
const quantity = /\d\s*(?:[kmgt]?i?b|[km]?bps|px|fps|ms|秒|分钟|小时|天|[s%％]|倍|元|张|个|次|页|[x×:]\s*\d)/i;
const hasLimit = text => boundary.test(text) || quantity.test(text);
const scopePrefix = /^(?:当前|目前)?先聚焦/;
const key = text => text.replace(/\s+/g, '').replace(/不超过|至多|最多|<=/g, '≤').replace(/不少于|至少|>=/g, '≥');

export function goalFields({title, constraints, output, criteria, steps, summary, actor}) {
  const compact = typeof constraints === 'string';
  const automatic = actor?.id === 'negus:focus';
  // A previous client flattened whole checklists. Some were then copied into an
  // automatic update. A manual edit, including an explicit empty value, wins.
  const checklist = /(?:^|；)[^；]*已(?:上线|交付|完成)[。；]|。；/.test(constraints || '')
    || (criteria && clauses(criteria).some(item => constraints?.includes(item) && !hasLimit(item)));
  if (compact && !(automatic && checklist)) return {title, constraints};

  // Never reintroduce superseded values from output/steps after an update.
  const candidates = compact ? clauses(constraints) : [
    ...clauses(summary), ...clauses(criteria), ...clauses(output), ...(steps || []).flatMap(step => clauses(step.text)),
  ];
  const scope = candidates.find(s => scopePrefix.test(s));
  const focus = scope?.split(/[，,]/)[0].replace(scopePrefix, '');
  const subject = focus?.replace(/为主的主页/, '');
  title = title.replace(/[\r\n]+/g, ' ');
  if (automatic) {
    if (subject && !/\d/.test(title) && /^(修复|优化|改进)/.test(title) && /[、，]/.test(title)) title = '优化' + subject;
    title = title.replace(/^(?:本次|当前)?目标[：:]\s*/, '').replace(/并继续(?:推进|推动)[^0-9]+$/, '');
  }

  const parts = new Map();
  for (let text of scope ? [scope, ...candidates] : candidates) {
    if (text !== scope && !hasLimit(text)) continue;
    if (/^(?:完成|输出|交付|生成|制作|提供|已完成|正在)/.test(text) && /[，,]/.test(text)) {
      text = text.split(/[，,]/).filter(hasLimit).join('，');
    }
    if (/^(?:排查|待排查|确认是否)/.test(text)) {
      text = text.split(/[，,]/).filter(part => hasLimit(part) && !/的逻辑$/.test(part)).join('，');
    }
    if (/^(?:第\d+步|已完成|已提交|已上线|已交付|正在)/.test(text) && !boundary.test(text)) continue;
    // Prefer the explicit current scope over paraphrases in the old checklist.
    if (scope && text !== scope && !/\d/.test(text)) {
      if (scopePrefix.test(text) && text.includes(focus)) continue;
      if (/保持不动/.test(text) && /不要改动/.test(scope)
          && text.match(/[\u4e00-\u9fa5]{2}页/g)?.some(page => scope.includes(page))) continue;
    }
    if (text === scope && subject && title.endsWith(subject) && !hasLimit(focus)) text = text.replace(/^[^，,]+[，,]?/, '');
    const id = key(text);
    if (id && !key(title).includes(id) && !parts.has(id)) parts.set(id, text);
  }
  return {title, constraints: [...parts.values()].join('；')};
}
