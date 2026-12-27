import { motionDuration } from "../../../shared/hooks/useMotion";
import { Send, Square } from "lucide-react";
import styles from "./ConversationComposer.module.css";
import { useCallback, useLayoutEffect, useRef, type ComponentPropsWithRef, type RefObject } from "react";

type Props = Omit<ComponentPropsWithRef<"textarea">, "ref" | "onPaste" | "onSubmit"> & {
  ref: RefObject<HTMLTextAreaElement | null>;
  onFiles?: (files: FileList) => void;
  submit: () => Promise<void>;
};

export function MessageInput({ onFiles, submit, onKeyDown, ...props }: Props) {
  const deleting = useRef(false);
  const resize = useCallback(() => {
    const textarea = props.ref.current;
    if (!textarea) return;
    const before = textarea.getBoundingClientRect().height;
    textarea.getAnimations().filter(a => a.id === "input-height").forEach(a => a.cancel());
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
    const after = textarea.getBoundingClientRect().height;
    const animate = textarea.value || deleting.current;
    deleting.current = false;
    if (!animate || !before || before === after || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const css = getComputedStyle(textarea);
    textarea.animate([{ height: before + "px" }, { height: after + "px" }], {
      id: "input-height", duration: motionDuration(textarea, "--duration-medium"),
      easing: css.getPropertyValue("--ease-out").trim(),
    });
  }, [props.ref]);
  useLayoutEffect(resize, [resize, props.value]);
  useLayoutEffect(() => {
    const textarea = props.ref.current;
    if (!textarea) return;
    let width = textarea.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === textarea.clientWidth) return;
      width = textarea.clientWidth;
      resize();
    });
    observer.observe(textarea);
    return () => observer.disconnect();
  }, [props.ref, resize]);

  return <textarea rows={2} {...props} onInput={event => {
    deleting.current = !event.currentTarget.value;
    props.onInput?.(event);
  }} onPaste={event => {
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
