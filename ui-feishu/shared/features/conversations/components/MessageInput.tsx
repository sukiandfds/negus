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
    // Measuring on the live textarea briefly expands the message viewport,
    // clamping scrollTop even when the final line count stays the same.
    const animate = textarea.value || deleting.current;
    deleting.current = false;
    const probe = textarea.cloneNode(false) as HTMLTextAreaElement;
    probe.removeAttribute("id");
    probe.removeAttribute("name");
    probe.removeAttribute("autofocus");
    probe.tabIndex = -1;
    probe.setAttribute("aria-hidden", "true");
    Object.assign(probe.style, {
      position: "fixed", top: "0", left: "0", visibility: "hidden",
      width: getComputedStyle(textarea).width, height: "auto", overflow: "hidden",
    });
    probe.value = textarea.value;
    textarea.after(probe);
    const height = probe.scrollHeight + "px";
    probe.remove();
    if (textarea.style.height === height) return;

    const before = textarea.getBoundingClientRect().height;
    textarea.getAnimations().filter(a => a.id === "input-height").forEach(a => a.cancel());
    textarea.style.height = height;
    const after = textarea.getBoundingClientRect().height;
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
