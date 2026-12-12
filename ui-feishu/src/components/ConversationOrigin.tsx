import { SmallTag } from './SmallTag';
import type { Conversation } from '../types';

export function ConversationOrigin({ origin, nativeSubagent }: Pick<Conversation, 'origin' | 'nativeSubagent'>) {
  return origin || nativeSubagent ? <SmallTag className="conversation-origin" tone={nativeSubagent || origin === 'assistant' ? 'ochre' : 'blue'}>{nativeSubagent ? 'Codex 子代理' : origin === 'codex' ? '来自codex' : `来自${origin === 'assistant' ? '助手' : '用户'}`}</SmallTag> : null;
}
