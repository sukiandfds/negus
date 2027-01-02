import { textFromItem } from '../conversations/content-blocks.mjs';
const actions = new Set([
  'commandExecution', 'fileChange', 'mcpToolCall', 'dynamicToolCall', 'collabAgentToolCall',
  'webSearch', 'imageGeneration', 'imageView', 'function_call', 'custom_tool_call', 'web_search_call', 'image_generation_call',
]);

function isReply(item) {
  if (item?.type === 'agent_message') return typeof item.message === 'string' && Boolean(item.message.trim());
  return (item?.type === 'agentMessage' || (item?.type === 'message' && item.role === 'assistant'))
    && Boolean(textFromItem(item).trim());
}

export const isModelOutput = item => actions.has(item?.type) || isReply(item);

export function outputKind(method, params) {
  if (method === 'item/agentMessage/delta' && params.delta?.trim()) return 'reply';
  if (method === 'item/started' || method === 'item/completed') {
    if (actions.has(params.item?.type)) return 'action';
    if (isReply(params.item)) return 'reply';
  }
  return '';
}

export function hasModelOutput(method, params) {
  return method === 'turn/completed' ? params.turn?.items?.some(isModelOutput) : Boolean(outputKind(method, params));
}
