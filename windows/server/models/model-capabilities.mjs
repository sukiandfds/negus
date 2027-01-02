import { catalogReasoningEfforts } from './model-catalog.mjs';
import { isReasoningEffort, protocolEfforts } from './reasoning-efforts.mjs';

// Import only structured hints, never provider prompts, URLs or arbitrary configuration.
export function providerHints(row) {
  const levels = row.supported_reasoning_levels ?? row.supportedReasoningEfforts
    ?? row.supported_reasoning_efforts ?? row.reasoning_efforts;
  const values = Array.isArray(levels) ? levels.map(item => typeof item === 'string'
    ? item : item?.effort ?? item?.reasoningEffort).filter(value => value && isReasoningEffort(value)) : [];
  const context = row.context_window ?? row.context_length ?? row.contextWindow;
  const modes = row.input_modalities ?? row.architecture?.input_modalities;
  return {
    supportedReasoningEfforts: [...new Set(values)].map(reasoningEffort => ({ reasoningEffort, description: '' })),
    contextWindow: Number.isSafeInteger(context) && context > 0 ? context : undefined,
    inputModalities: Array.isArray(modes) ? [...new Set(modes.filter(mode => typeof mode === 'string'
      && /^[a-z][a-z0-9_-]{0,31}$/u.test(mode)))].slice(0, 16) : undefined,
  };
}

export const withVerifiedReasoning = entry => {
  const supportedReasoningEfforts = entry.supportedReasoningEfforts?.length
    ? entry.supportedReasoningEfforts : catalogReasoningEfforts(entry.model) ?? [];
  return { ...entry, supportedReasoningEfforts,
    ...(!supportedReasoningEfforts.length && { manualEfforts: protocolEfforts }) };
};
