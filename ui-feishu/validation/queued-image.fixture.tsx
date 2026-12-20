import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { FollowUpQueue } from '../shared/features/conversations/components/FollowUpQueue';
import { ConversationComposer, type ConversationComposerHandle } from '../shared/features/conversations/components/ConversationComposer';
import type { MediaFile } from '../shared/shared/model/media';
import '../src/style.css';

const old: MediaFile = { id: 'already-uploaded', name: 'old.png', mimeType: 'image/png', url: '/api/media/already-uploaded?webpOnly=1' };
const queued = { id: 'waiting', threadId: 'fixture', submissionId: 'waiting', text: '带图等候', state: 'pending' as const, createdAt: '2026-12-12T00:00:00Z', attachments: [old], attachmentIds: [old.id], updatedAt: '', position: 0, error: '' };
const ok = async () => true;

function Fixture() {
  const composer = useRef<ConversationComposerHandle>(null);
  const [waiting, setWaiting] = useState(true);
  const [sent, setSent] = useState<MediaFile[]>([]);
  const remove = async () => { setWaiting(false); return true; };
  return <>
    <FollowUpQueue items={waiting ? [queued] : []} busy={false} error=""
      onEdit={item => composer.current!.editQueuedMessage(item, remove)}
      onRemove={remove} onMove={ok} onRetry={ok} onSendNow={ok} />
    <ConversationComposer ref={composer} {...({ selected: true, connected: true, status: {}, contextStatus: {}, models: [], shownModel: '', shownEffort: '' } as any)}
      onSend={async (_text, _previews, _thread, finish) => { setSent(await finish!('resend')); return true; }} />
    <output>{sent.length ? JSON.stringify(sent) : ''}</output>
  </>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
