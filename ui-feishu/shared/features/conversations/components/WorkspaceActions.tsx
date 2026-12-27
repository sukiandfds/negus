import { useState } from 'react';
import { Check, Ellipsis, Pencil, Share2, X } from 'lucide-react';
import { DropdownMenu } from '../../../components/DropdownMenu';
import { MessageSelectionBar } from './MessageSelectionBar';

type Workspace = '对话' | '群聊';

export function WorkspaceActions({
  label,
  onShare,
  onRename,
  shareDisabled,
  renameDisabled,
}: {
  label: Workspace;
  onShare: () => void;
  onRename: () => void;
  shareDisabled?: boolean;
  renameDisabled?: boolean;
}) {
  const shareLabel = '分享当前' + label;
  const renameLabel = '重命名' + label;
  return <DropdownMenu label={'更多' + label + '操作'} icon={<Ellipsis size={20}/>} items={[
    { label: shareLabel, icon: <Share2 size={16}/>, disabled: shareDisabled, onClick: onShare },
    { label: renameLabel, icon: <Pencil size={16}/>, disabled: renameDisabled, onClick: onRename },
  ]}/>;
}

export function RenameBar({
  label,
  draft,
  setDraft,
  busy,
  lockCancel,
  onSave,
}: {
  label: Workspace;
  draft: string;
  setDraft: (value: string | null) => void;
  busy: boolean;
  lockCancel?: boolean;
  onSave: (name: string) => Promise<void>;
}) {
  return (
    <form
      className="rename-bar"
      onSubmit={event => {
        event.preventDefault();
        void onSave(draft.trim());
      }}
    >
      <input aria-label={label + '名称'} value={draft} maxLength={120} onChange={event => setDraft(event.target.value)} autoFocus />
      <button className="icon-button" aria-label={'保存' + label + '名称'} disabled={!draft.trim() || busy}>
        <Check size={17} />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="取消重命名"
        disabled={lockCancel && busy}
        onClick={() => setDraft(null)}
      >
        <X size={17} />
      </button>
    </form>
  );
}

export function useMessageSelection(sourceId: string) {
  const [selection, setSelection] = useState<{ sourceId: string; ids: Set<string> } | null>(null);
  const [forwardDialog, setForwardDialog] = useState(false);
  const [forwardError, setForwardError] = useState('');
  const [forwardBusy, setForwardBusy] = useState(false);
  const selectedIds = selection?.sourceId === sourceId ? selection.ids : null;
  const clearSelection = () => setSelection(null);
  const toggleSelection = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelection({ sourceId, ids: next });
  };
  const selectionBar = selectedIds && (
    <MessageSelectionBar
      selectedCount={selectedIds.size}
      onForward={() => {
        setForwardError('');
        setForwardDialog(true);
      }}
      onCancel={clearSelection}
    />
  );
  return {
    selectedIds,
    selectionBar,
    toggleSelection,
    clearSelection,
    forwardDialog,
    setForwardDialog,
    forwardBusy,
    setForwardBusy,
    forwardError,
    setForwardError,
  };
}
