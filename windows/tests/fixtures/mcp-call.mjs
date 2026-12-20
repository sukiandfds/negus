import { readdirSync, readFileSync } from 'node:fs';

const definitions = new URL('../../server/external-assistant/mcp-groups/', import.meta.url);
const actions = new Map(readdirSync(definitions)
  .filter(file => file.endsWith('.json'))
  .flatMap(file => {
    const source = readFileSync(new URL(file, definitions), 'utf8').trim();
    return source ? JSON.parse(source).groups.flatMap(group => group.actions.map(action =>
      [action.tool, { ...action, group: group.name }])) : [];
  }));

export function toolCall(name, args = {}) {
  const action = actions.get(name);
  if (!action) return { name, arguments: args };
  const aliases = new Map(Object.entries(action.fields ?? {}).map(([wire, field]) => [field, wire]));
  return {
    name: action.group,
    arguments: { action: action.name, ...Object.fromEntries(
      Object.entries(args).map(([field, value]) => [aliases.get(field) ?? field, value])) },
  };
}

export function actionSchema(tools, action) {
  const mapped = actions.get(action);
  const schema = tools.find(tool => tool.name === (mapped?.group ?? action))?.inputSchema;
  if (!mapped) return schema;
  return (schema?.oneOf ?? schema?.anyOf ?? [schema]).find(variant =>
    variant?.properties?.action?.const === mapped.name ||
    variant?.properties?.action?.enum?.includes(mapped.name));
}
