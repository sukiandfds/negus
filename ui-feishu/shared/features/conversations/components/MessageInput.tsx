import { Send, Square } from "lucide-react";
import styles from "./ConversationComposer.module.css";
import { useEffect, type ComponentPropsWithRef, type RefObject } from "react";

type Props = Omit<ComponentPropsWithRef<"textarea">, "ref" | "onPaste" | "onSubmit"> & {
  ref: RefObject<HTMLTextAreaElement | null>;
  onFiles?: (files: FileList) => void;
  submit: () => Promise<void>;
};

export function MessageInput({ onFiles, submit, onKeyDown, ...props }: Props) {
  useEffect(() => {
    const textarea = props.ref.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [props.ref, props.value]);

  return <textarea rows={2} {...props} onPaste={event => {
    if (!onFiles || !event.clipboardData.files.length) return;
    event.preventDefault();
    onFiles(event.clipboardData.files);
  }} onKeyDown={event => {
    if (event.nativeEvent.isComposing) return;
    onKeyDown?.(event);
    if (!event.defaultPrevented && event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  }} />;
}

export function MessageAction({ label, disabled, stop, action }: {
  label: string;
  disabled: boolean;
  stop: boolean;
  action: () => void;
}) {
  return <button className={styles.sendButton} type="button" title={label} aria-label={label} disabled={disabled} onClick={() => action()}>
    {stop ? <Square className={styles.stopIcon} aria-hidden="true" /> : <Send aria-hidden="true" />}
  </button>;
}
