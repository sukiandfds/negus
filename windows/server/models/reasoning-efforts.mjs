// Protocol values accepted consistently by configuration and ordinary conversation routes.
export const protocolEfforts = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
export const isReasoningEffort = value => value === '' || protocolEfforts.includes(value);
