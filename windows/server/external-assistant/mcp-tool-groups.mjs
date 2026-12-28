import { readdirSync, readFileSync } from 'node:fs';
import { z } from 'zod';

const directory = new URL('./mcp-groups/', import.meta.url);
const identifier = z.string().trim().min(1);
const mapping = z.strictObject({
  groups: z.array(z.strictObject({
    name: identifier,
    description: z.string(),
    web: identifier,
    actions: z.array(z.strictObject({
      name: identifier,
      tool: identifier,
      tip: identifier.optional(),
      fields: z.record(identifier, identifier).optional(),
    })),
  })),
});

function loadGroups() {
  let files;
  try {
    files = readdirSync(directory);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const groups = [];
  const names = new Set();
  const tools = new Set();
  for (const file of files.filter(name => name.endsWith('.json')).sort()) {
    const text = readFileSync(new URL(encodeURIComponent(file), directory), 'utf8').trim();
    if (!text) continue;
    try {
      for (const group of mapping.parse(JSON.parse(text)).groups) {
        if (names.has(group.name)) throw Error('重复分组 ' + group.name);
        names.add(group.name);
        const actions = new Set();
        for (const { name, tool } of group.actions) {
          if (actions.has(name)) throw Error('重复动作 ' + group.name + '.' + name);
          if (tools.has(tool)) throw Error('重复映射工具 ' + tool);
          actions.add(name);
          tools.add(tool);
        }
        groups.push(group);
      }
    } catch (error) {
      throw Error(file + ' 分组配置错误：' + error.message, { cause: error });
    }
  }
  return groups;
}

export function signature(name, schema) {
  const fields = Object.keys(schema.shape).filter(key => key !== 'action');
  const required = fields.filter(key => !schema.shape[key].isOptional());
  const args = required.length ? required : fields.slice(0, 2).map(key => key + '?');
  return args.length ? name + '(' + args.join(',') + ')' : name;
}

// Share creation guidance across tools/list, action schemas and the assistant index.
const creationTip = (entry, effort) =>
  `${entry}时，若已指定分组和模型，直接传 modelProviderId 和 model，指定强度再传 ${effort}。不要先用默认模型创建再切换。`;
const creationGuides = {
  conv_session: {
    tools: ['conversation_create'],
    text: creationTip('新建对话', 'effort') + '首条消息用创建回执的 threadId 作为 message_submit 的 thread。',
  },
  source_task: {
    tools: ['create_background_task', 'delegate_task'],
    text: creationTip('新建或委派后台任务', 'reasoningEffort'),
  },
  project_assignment: {
    tools: ['task_create', 'repair_task_create', 'task_delegate'],
    text: creationTip('创建项目任务、修复任务或委派子任务', 'effort'),
  },
};

function actionSchema({ name, tool, fields = {}, schema, description }) {
  const aliases = new Map();
  for (const [external, original] of Object.entries(fields)) {
    if (!Object.hasOwn(schema.shape, original) || aliases.has(original))
      throw Error(tool + ' 字段映射无效：' + original);
    aliases.set(original, external);
  }
  const shape = { action: z.literal(name) };
  for (const [key, validator] of Object.entries(schema.shape)) {
    const external = aliases.get(key) ?? key;
    if (Object.hasOwn(shape, external)) throw Error(tool + ' 字段冲突：' + external);
    shape[external] = validator;
  }
  return z.strictObject(shape).describe(description);
}

// Only the static map is shared. Handlers close over the current MCP connection.
const definitions = loadGroups();
export function createToolGroups(expose) {
  const groups = structuredClone(definitions);
  const mapped = new Map(groups.flatMap(group => group.actions.map(action => [action.tool, action])));

  function register(name, description, schema, write, execute) {
    const action = mapped.get(name);
    if (!action) return expose(name, description, schema, write, execute);
    if (action.execute) throw Error('重复注册工具 ' + name);
    Object.assign(action, { description, schema, write, execute });
  }

  function flush(describe) {
    for (const group of groups) {
      const actions = group.actions.filter(action => action.execute);
      if (!actions.length) continue;
      const guide = creationGuides[group.name];
      const targets = guide && actions.filter(a => guide.tools.includes(a.tool));
      if (targets?.length) {
        group.description = guide.text + group.description;
        targets[0].tip = [targets[0].tip, guide.text].filter(Boolean).join(' ');
        for (const target of targets) target.description = guide.text + target.description;
      }
      const byName = new Map(actions.map(action => [action.name, action]));
      const schema = z.discriminatedUnion('action', actions.map(actionSchema));
      describe?.(group, schema.options.map((s, i) => signature(actions[i].name, s)).join(' '), actions);
      expose(group.name, group.description, schema, actions.some(action => action.write),
        ({ action, ...args }, context) => {
          const { fields, execute } = byName.get(action);
          if (!fields) return execute(args,context);
          return execute(Object.fromEntries(Object.entries(args).map(([key, value]) =>
            [Object.hasOwn(fields, key) ? fields[key] : key, value])),context);
        },
        input => byName.get(input?.action)?.tool ?? group.name);
    }
  }

  return { register, flush };
}
