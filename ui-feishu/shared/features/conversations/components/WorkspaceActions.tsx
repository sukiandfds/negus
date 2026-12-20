import { useState } from 'react';
import { Check, PanelRight, Pencil, Share2, X } from 'lucide-react';
import { MessageSelectionBar } from './MessageSelectionBar';

type Workspace = '对话' | '群聊';

export function WorkspaceActions({
  label,
  details,
  onShare,
  onRename,
  onToggleDetails,
  shareDisabled,
  renameDisabled,
  detailsDisabled,
}: {
  label: Workspace;
  details: boolean;
  onShare: () => void;
  onRename: () => void;
  onToggleDetails: () => void;
  shareDisabled?: boolean;
  renameDisabled?: boolean;
  detailsDisabled?: boolean;
}) {
  const shareLabel = '分享当前' + label;
  const renameLabel = '重命名' + label;
  const detailsLabel = label + '详情';
  return (
    <>
      <button className="icon-button" title={shareLabel} aria-label={shareLabel} disabled={shareDisabled} onClick={onShare}>
        <Share2 size={17} />
      </button>
      <button className="icon-button" title={renameLabel} aria-label={renameLabel} disabled={renameDisabled} onClick={onRename}>
        <Pencil size={16} />
      </button>
      <button
        className={'icon-button ' + (details ? 'pressed' : '')}
        title={detailsLabel}
        aria-label={detailsLabel}
        aria-expanded={details}
        disabled={detailsDisabled}
        onClick={onToggleDetails}
      >
        <PanelRight size={17} />
      </button>
    </>
  );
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
