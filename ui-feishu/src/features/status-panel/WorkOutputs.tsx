import { SmallTag } from '../../components/SmallTag';
import type { ContentBlock, SessionMessage } from '../../../shared/features/conversations/model/types';
import { ContentRenderer } from '../../../shared/features/conversations/rendering/ContentRenderer';
import {usePanelRows} from './panelCache';

function outputTitle(blocks: ContentBlock[] = []) {
  if (blocks.length > 1) return `${blocks.length} 个文件`;
  const [block] = blocks;
  if (!block) return '';
  const name = ('file' in block && block.file?.name) || (block.type === 'file' && block.name);
  return name ? name.split(/[\\/]/).pop() : '';
}

// Use the conversation's own renderer so previews and downloads retain their existing access checks.
export function WorkOutputs({ thread, turn, revision, conversationId }: { thread: string; turn: string; revision:string; conversationId?: string }) {
  const {data:messages=[],error}=usePanelRows<SessionMessage>(thread,'outputs',revision,turn,conversationId);
  if(error)return <p role="alert">读取产物失败：{error}</p>;
  return messages.length ? <section aria-label="本次产物">
    {messages.slice().reverse().map(message=><div className="sp-detail" key={message.id}>
      <SmallTag className="sp-tag sp-output">本次产物</SmallTag>
      <strong>{outputTitle(message.blocks)}</strong>
      <div className="sp-output-content"><ContentRenderer threadId={thread} message={message}/></div>
    </div>)}
  </section> : null;
}
