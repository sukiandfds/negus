import type { ConversationState, DirectoryState } from "../project-directory/model/workspaceTypes";
import { useEffect, useRef, useState } from "react";
import { tileLabel, tileMessage } from "../../../../windows/server/desktop/layout.mjs";
import { MessageInput } from "../conversations/components/MessageInput";
import { isPendingThread } from "../conversations/model/pendingThread";
import { navigateChat } from "../conversations/model/chatRoute";
import { EditableDesktop } from "../desktop/EditableDesktop";
import { useDesktopWorkspace } from "../desktop/useDesktopWorkspace";
import { useProjectConversations } from "../conversations/hooks/useProjectConversations";
import dialogStyles from "../conversations/components/ConversationActions.module.css";
import styles from "../settings/SettingsPage.module.css";

export function WorkspacePanel({ onTasks, onClose, source, directory, onThread }: {
  onTasks: () => void; onClose: () => void; source: ConversationState; directory: DirectoryState; onThread: (id: string) => void;
}) {
  const conversations = useProjectConversations(source);
  useEffect(() => {
    onThread(conversations.selectedId);
    return () => onThread('');
  }, [conversations.selectedId, onThread]);
  const workspace = useDesktopWorkspace(conversations.session, conversations.executionStatus);
  const [editing, setEditing] = useState(false);
  const [ready, setReady] = useState(false);
  const [discussing, setDiscussing] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const selected = workspace.tiles.find(tile => tile.id === workspace.selectedId);
  const personal = directory.projects.find((entry) => entry.kind === "personal");

  useEffect(() => {
    if (!conversations.initialSyncReady || conversations.loadingList || !personal?.root) return;
    let alive = true;
    void conversations.prepareDesktopConversation(personal.root).then((value) => { if (alive) setReady(value); });
    return () => { alive = false; };
  }, [conversations.initialSyncReady, conversations.loadingList, personal?.root, conversations.prepareDesktopConversation]);

  const open = (threadId: string) => {
    onClose();
    navigateChat({ threadId });
  };
  useEffect(() => {
    if (!discussing) return;
    if (!selected) { setDiscussing(false); return; }
    dialog.current?.showModal();
  }, [discussing, selected?.id]);
  useEffect(() => {
    if (sent && conversations.selectedId && !isPendingThread(conversations.selectedId)) open(conversations.selectedId);
  }, [sent, conversations.selectedId]);
  const cancel = () => { setDiscussing(false); setDraft(""); setError(""); };
  const submit = async () => {
    if (!selected || !draft.trim() || sending || sent || !ready) return;
    setSending(true);
    setError("");
    try {
      if (await conversations.sendMessage(tileMessage(selected, draft))) setSent(true);
      else setError("发送失败，请检查对话状态后重试。");
    } catch { setError("发送失败，请检查对话状态后重试。"); }
    finally { setSending(false); }
  };
  return <div className={styles.featurePanel}>
    <header className={styles.featureHeader}>
      <div><h1>工作台</h1><p>查看当前任务与自动化，编辑布局可调整组件和时钟。</p></div>
      <div className={styles.featureActions}>
        <button type="button" onClick={() => setEditing((value) => !value)} disabled={!ready || sending || discussing}>{editing ? "完成编辑" : "编辑布局"}</button>
        <button type="button" onClick={onTasks}>全部后台任务</button>
        <button type="button" onClick={onClose}>返回消息</button>
      </div>
    </header>
    {selected && discussing && <dialog ref={dialog} className={dialogStyles.dialog}
      aria-label="针对该区域对话" onCancel={event => { if (sending) event.preventDefault(); else cancel(); }}>
      <label>{tileLabel(selected)}
        <MessageInput ref={input} value={draft} onChange={event => setDraft(event.target.value)}
          placeholder="说说怎么改" disabled={sending || sent} submit={submit} style={{maxHeight:"40vh",resize:"none"}} />
      </label>
      {conversations.providerSwitch && <div className={styles.featureActions}>
        <button onClick={conversations.continueProviderSwitch}>继续当前会话</button>
        <button onClick={conversations.cancelProviderSwitch}>取消切换</button>
      </div>}
      {error && <p role="alert">{conversations.sendPreparationError || conversations.sessionError || error}</p>}
      <footer>
        <button onClick={cancel} disabled={sending}>取消</button>
        <button onClick={() => void submit()} disabled={!draft.trim() || sending || sent}>发送</button>
      </footer>
    </dialog>}
    {!ready ? <p className={styles.featureState}>{conversations.connected ? "正在连接工作台…" : "正在连接 Negus…"}</p> : <div className={styles.desktopFeature}>
      <EditableDesktop
        editing={editing}
        onEditingChange={setEditing}
        workspace={workspace}
        active={ready}
        connected={conversations.connected}
        directory={directory}
        cachedSessions={source.cachedSessions}
        onSelect={open}
        onDiscuss={() => setDiscussing(true)}
      />
    </div>}
  </div>;
}
