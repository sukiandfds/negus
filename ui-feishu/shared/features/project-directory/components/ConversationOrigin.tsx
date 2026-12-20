import { SmallTag } from '../../../components/SmallTag';
import type { Conversation } from '../model/workspaceTypes';

export function ConversationOrigin({ origin, creatorName, nativeSubagent }: Pick<Conversation, 'origin' | 'creatorName' | 'nativeSubagent'>) {
  if (!origin && !nativeSubagent) return null;
  const name = origin === 'assistant' ? creatorName || '助手' : origin === 'codex' ? 'codex' : '用户';
  return <SmallTag className="conversation-origin" tone={nativeSubagent || origin === 'assistant' ? 'ochre' : 'blue'}>{nativeSubagent ? 'Codex 子代理' : `来自${name}`}</SmallTag>;
}
