import { requestedBackgroundRoute } from '../tasks/model-policy.mjs';

export const GROUP_SELECTOR_MODEL = 'deepseek-flash';
export const GROUP_SELECTOR_EFFORT = 'low';
export const GROUP_SELECTOR_CONTEXT_LIMIT = 8;
export const GROUP_SELECTOR_MAX_OUTPUT_TOKENS = 2048;
const GROUP_SELECTOR_TIMEOUT_MS = 30000;
const selectionFormat = members => ({
  type: 'json_schema',
  name: 'group_agent_selection',
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      agentIds: {
        type: 'array',
        minItems: 1,
        uniqueItems: true,
        items: { type: 'string', enum: members.map(member => member.id) },
      },
      intent: { type: 'string', enum: ['answer', 'progress', 'control', 'read_only'] },
      control: { type: 'string', enum: ['none', 'hold_goal', 'clear_hold'] },
    },
    required: ['agentIds', 'intent', 'control'],
  },
});

const clip = (value, length) => String(value || '').trim().slice(0, length);

const contextMessage = message => ({
  id: String(message?.id || ''),
  type: String(message?.type || ''),
  authorId: String(message?.authorId || ''),
  authorName: clip(message?.authorName, 80),
  agentId: String(message?.agentId || ''),
  text: clip(message?.text, 600),
  targetAgentIds: Array.isArray(message?.targetAgentIds) ? message.targetAgentIds : [],
  ...(message?.replyTo?.text ? { replyTo: clip(message.replyTo.text, 300) } : {}),
});

export function buildGroupSelectionContext({
  messages = [], quoted = null, shared = null, activeWorks = [], limit = GROUP_SELECTOR_CONTEXT_LIMIT,
} = {}) {
  return {
    messages: messages
      .filter(message => message?.id && (message.text || message.attachments?.length))
      .slice(-Math.max(1, limit))
      .map(contextMessage),
    quoted: quoted ? contextMessage(quoted) : null,
    goal: shared?.goal ? { id: shared.goal.id, title: shared.goal.title } : null,
    hold: shared?.hold ? { active: shared.hold.active, reason: shared.hold.reason } : null,
    activeWorks: (Array.isArray(activeWorks) ? activeWorks : []).map(work => ({
      agentId: work.agentId, agentName: work.agentName, workId: work.workId, phase: work.phase,
    })),
  };
}

export function groupSelectionPrompt({ text = '', members = [], context = {} } = {}) {
  const employees = members.map(member => ({
    id: String(member.id || ''),
    name: clip(member.name, 80),
    responsibility: clip(member.responsibility, 500),
  })).filter(member => member.id);
  return [
    '你是群聊消息的后台路由小助手。你的唯一工作是判断当前用户消息应唤醒本群的哪些员工；不要回复用户消息。',
    '群内员工见下面 members，每项含 id、name、responsibility。只能从这些 id 中选择，不能使用名单外身份。',
    '以用户当前原话表达的真实意图为准，结合成员职责、引用消息和近期群聊自主判断一名、多名或全部员工，人数不设默认值。',
    '没有明确指向时，根据职责和上下文判断实际需要接手的员工；不要让职位名称、群内顺序或某个固定接待人替用户决定。',
    '引用、追问、极短或省略式消息必须结合引用和近期上下文判断接续对象。',
    '用户问“进度/结果如何”或继续同一件事时，优先选该目标已经在途或刚完成的负责人，intent=progress；不要把同一件事交给另一名员工重复开工。',
    '用户针对正在进行的修改说“先别改/先停/不要继续写”时，intent=control、control=hold_goal；明确恢复写入时 control=clear_hold。控制消息也选出当前负责人，由该负责人用只读方式说明已停在哪一步。',
    '用户是在新安排一项只读检查（例如“先核对/先看一下，暂不修改”），不是在叫停已有工作，intent=read_only、control=none，由新任务只读完成。普通消息 control=none。',
    '一般问题只选最需要的一名员工；只有不同职责确实需要并行、用户明确点名多人，或多人各有独立结论时，才选多人。避免全员刷屏。',
    '返回含非空 agentIds 数组及 intent、control 的 JSON 对象，ID 不得重复。转发的资料也按内容和职责选择接收员工。',
    '不要执行工作、调用工具、访问文件或网络、发布消息或修改数据。',
    '',
    `members：${JSON.stringify(employees)}`,
    `用户当前消息：${clip(text || '请查看附件。', 6000)}`,
    `引用消息：${JSON.stringify(context?.quoted || null)}`,
    `近期群聊：${JSON.stringify(context?.messages || [])}`,
    `当前共享目标：${JSON.stringify(context?.goal || null)}`,
    `当前停写：${JSON.stringify(context?.hold || null)}`,
    `正在工作的员工与任务：${JSON.stringify(context?.activeWorks || [])}`,
  ].join('\n');
}

const jsonCandidateAt = (value, start) => {
  let depth = 0;
  let quote = false;
  let escaped = false;
  for (let index = start; index < value.length; index += 1) {
    const char = value[index];
    if (escaped) { escaped = false; continue; }
    if (char === '\\') { if (quote) escaped = true; continue; }
    if (char === '"') { quote = !quote; continue; }
    if (quote) continue;
    if (char === '{') depth += 1;
    if (char === '}' && --depth === 0) {
      try { return JSON.parse(value.slice(start, index + 1)); } catch { return null; }
    }
  }
  return null;
};

const selectionObjectFrom = text => {
  const value = String(text || '').trim().replace(/^```(?:json)?\s*/iu, '').replace(/\s*```$/u, '');
  try {
    const whole = JSON.parse(value);
    if (whole && Object.hasOwn(whole, 'agentIds')) return whole;
  } catch {}
  let otherObject = null;
  for (let start = value.lastIndexOf('{'); start >= 0;) {
    const candidate = jsonCandidateAt(value, start);
    if (candidate && Object.hasOwn(candidate, 'agentIds')) return candidate;
    if (candidate) otherObject = candidate;
    if (start === 0) break;
    start = value.lastIndexOf('{', start - 1);
  }
  if (otherObject) return otherObject;
  throw new Error('选人结果不是有效 JSON');
};

export function parseGroupAgentSelection(text, members = []) {
  const parsed = selectionObjectFrom(text);
  if (!Array.isArray(parsed.agentIds)) throw new Error('选人结果缺少 agentIds 数组');
  const requested = parsed.agentIds;
  const ids = [...new Set(requested.map(id => String(id || '').trim()).filter(Boolean))];
  const allowed = new Set(members.map(member => String(member.id || '')));
  if (ids.some(id => !allowed.has(id))) throw new Error('选人结果包含群外员工');
  if (!ids.length) throw new Error('选人结果为空');
  return ids;
}

export function parseGroupSelection(text, members = []) {
  const parsed = selectionObjectFrom(text);
  const agentIds = parseGroupAgentSelection(text, members);
  return {
    agentIds,
    intent: ['answer', 'progress', 'control', 'read_only'].includes(parsed.intent) ? parsed.intent : 'answer',
    control: ['hold_goal', 'clear_hold'].includes(parsed.control) ? parsed.control : 'none',
  };
}

export function createGroupMessageSelector({
  modelProviders, tasks = () => [], timeoutMs = GROUP_SELECTOR_TIMEOUT_MS,
} = {}) {
  return {
    async select({ text = '', members = [], context = {}, origin } = {}) {
      if (!modelProviders) throw new Error('群聊选人模型服务未连接');
      if (typeof modelProviders.complete !== 'function') throw new Error('群聊选人需要无工具 Responses 文本接口');
      const startedAt = Date.now();
      const route = await requestedBackgroundRoute(modelProviders, {
        model: GROUP_SELECTOR_MODEL,
        reasoningEffort: GROUP_SELECTOR_EFFORT,
      }, tasks());
      if (route.model !== GROUP_SELECTOR_MODEL || route.reasoningEffort !== GROUP_SELECTOR_EFFORT) {
        throw new Error(`群聊选人要求 ${GROUP_SELECTOR_MODEL}/${GROUP_SELECTOR_EFFORT}`);
      }
      const completion = await modelProviders.complete({
        modelProviderId: route.modelProviderId,
        model: route.model,
        reasoningEffort: GROUP_SELECTOR_EFFORT,
      }, {
        instructions: '你是无工具的后台消息路由函数。禁止调用工具、执行命令、访问网络或产生外部副作用；只按用户消息和给定上下文返回 JSON。',
        input: groupSelectionPrompt({ text, members, context }),
        maxOutputTokens: GROUP_SELECTOR_MAX_OUTPUT_TOKENS,
        textFormat: selectionFormat(members),
        timeoutMs,
        origin,
      });
      const selected = parseGroupSelection(completion.text, members);
      return {
        ...selected,
        selection: {
          model: route.model,
          modelProviderId: route.modelProviderId,
          reasoningEffort: route.reasoningEffort,
          routing: route.taskRouting || null,
          durationMs: Date.now() - startedAt,
        },
      };
    },
  };
}
