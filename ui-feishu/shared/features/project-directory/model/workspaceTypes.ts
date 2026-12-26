import type { useProjectConversations } from '../../conversations/hooks/useProjectConversations';
import type { useProjectDirectory } from '../hooks/useProjectDirectory';
import type { useUsageMonitor } from '../../usage-monitor/hooks/useUsageMonitor';
import type { SessionSummary } from '../../conversations/model/types';

export type ConversationState = ReturnType<typeof useProjectConversations>;
export type DirectoryState = ReturnType<typeof useProjectDirectory>;
export type UsageState = ReturnType<typeof useUsageMonitor>;
export type Section = 'messages' | 'employees' | 'tasks' | `plugin:${string}`;
export type ConversationFilter = 'all' | 'employees' | 'projects' | 'background';
export type ChatTab = 'messages' | 'files';
export type Conversation = {
  id: string; name: string; subtitle: string; agentId?: string;
  threadId?: string | null; conversationId?: string | null; time?: string | null;
  main?: boolean; active?: boolean; pending?: boolean; session?: SessionSummary; sourceRevision?: string;
  origin?: 'user' | 'assistant' | 'codex';
  creatorName?: string;
  nativeSubagent?: boolean;
  kind?: 'project' | 'automation' | 'group'; label?: string; preview?: string; roomId?: string;
  projectId?: string; children?: Conversation[];
};
