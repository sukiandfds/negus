import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { ConversationState } from '../../project-directory/model/workspaceTypes';
import dialogStyles from './ConversationActions.module.css';

export function ProviderSwitchDialog({ c }: { c: ConversationState }) {
  const providerDialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (c.providerSwitch) providerDialogRef.current?.showModal();
  }, [c.providerSwitch]);
  if (!c.providerSwitch) return null;
  return createPortal(
    <dialog
      ref={providerDialogRef}
      className={dialogStyles.dialog}
      aria-label="切换模型配置"
      onCancel={event => {
        event.preventDefault();
        if (!c.providerSwitchBusy) c.cancelProviderSwitch();
      }}
    >
      <header>
        <strong>切换模型配置</strong>
        <button type="button" aria-label="关闭" disabled={c.providerSwitchBusy} onClick={() => c.cancelProviderSwitch()}>
          <X />
        </button>
      </header>
      <p>{c.providerSwitch.canCopy ? "继续在当前会话中发送，或带着完整上下文创建新对话。"
        : c.executionStatus.active ? "当前轮次结束后，使用新配置发送。" : "使用新配置在当前会话中发送。"}</p>
      <p className={dialogStyles.source}>
        目标配置：{c.providerSwitch.providerName} · {c.providerSwitch.model.split('::').at(-1)}
      </p>
      {c.providerSwitchError ? (
        <p role="alert" className={dialogStyles.error}>
          {c.providerSwitchError}
        </p>
      ) : null}
      <footer>
        <button type="button" disabled={c.providerSwitchBusy} onClick={c.continueProviderSwitch}>
          继续当前会话
        </button>
        {c.providerSwitch.canCopy && <button type="button" disabled={c.providerSwitchBusy} onClick={() => void c.confirmProviderSwitch()}>
          {c.providerSwitchBusy ? '正在创建…' : '创建新对话'}
        </button>}
        <button type="button" disabled={c.providerSwitchBusy} onClick={() => c.cancelProviderSwitch()}>
          取消
        </button>
      </footer>
    </dialog>,
    document.body
  );
}
