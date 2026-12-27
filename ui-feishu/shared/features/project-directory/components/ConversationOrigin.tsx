import { SmallTag } from '../../../components/SmallTag';
import type { Conversation } from '../model/workspaceTypes';

type Origin = Pick<Conversation, 'origin' | 'creatorName' | 'nativeSubagent'>;

function originText({ origin, creatorName, nativeSubagent }: Origin) {
  if (!origin && !nativeSubagent) return null;
  const name = origin === 'assistant' ? creatorName || '助手' : origin === 'codex' ? 'codex' : '用户';
  return nativeSubagent ? 'Codex 子代理' : `来自 ${name}`;
}

export function ConversationOrigin(props: Origin) {
  const text = originText(props);
  return text && <SmallTag className="conversation-origin" tone={props.nativeSubagent || props.origin === 'assistant' ? 'ochre' : 'blue'}>{text}</SmallTag>;
}
