export interface CodexModel {
  id: string;
  model: string;
  modelProviderId?: string;
  providerDisplayName?: string;
  available?: boolean;
  experimental?: boolean;
  displayName: string;
  description: string;
  isDefault: boolean;
  manualEfforts?: string[];
  supportedReasoningEfforts: Array<{
    reasoningEffort: string;
    description: string;
  }>;
}

export interface ModelUpdateResult {
  switched?: boolean;
  threadId?: string;
  model: string;
  modelProvider: string;
  reasoningEffort: string;
}
