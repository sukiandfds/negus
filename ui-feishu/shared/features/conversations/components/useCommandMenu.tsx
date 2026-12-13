import { useEffect, useState, type KeyboardEvent, type RefObject } from "react";
import { Sparkles } from "lucide-react";
import { toolOptions, useNativeSkills } from "./toolOptions";
import { goalCapabilityOptions } from "../../goals/model/capability";
import { useDismissibleLayer } from "../../../shared/hooks/useDismissibleLayer";
import { SlashCommandMenu, type SlashCommandOption } from "./SlashCommandMenu";
import styles from "./ConversationComposer.module.css";

interface SlashState { start: number; end: number; query: string; replaceDraft?: boolean }

const slashCommands: SlashCommandOption[] = [
  { id: "compact", command: "/compact", group: "会话", label: "压缩上下文", detail: "整理当前对话上下文" },
  { id: "stop", command: "/stop", group: "会话", label: "停止任务", detail: "停止当前正在运行的任务" },
  { id: "review", command: "/review", group: "Codex", label: "审查当前项目", detail: "调用原生 Codex reviewer" },
];

type Options = {
  text: string;
  setText: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onInterrupt: () => Promise<boolean>;
  disabled: boolean;
  provider?: string;
  group?: { stopLabel: string; stopDetail: string };
};

export function useCommandMenu({ text, setText, textareaRef, onInterrupt, disabled, provider, group }: Options) {
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [index, setIndex] = useState(0);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const skills = useNativeSkills(Boolean(slash), provider);
  const close = () => setSlash(null);
  const commands = group
    ? [{ id: "stop", command: "/stop", group: "会话", label: group.stopLabel, detail: group.stopDetail }]
    : slashCommands;
  const query = slash?.query.toLocaleLowerCase();
  const options = slash ? [...commands, ...goalCapabilityOptions, ...toolOptions, ...skills]
    .filter(option => !query || option.command.slice(1).toLocaleLowerCase().startsWith(query)) : [];
  const groups = new Map<string, SlashCommandOption[]>();
  for (const option of options) {
    const items = groups.get(option.group);
    if (items) items.push(option);
    else groups.set(option.group, [option]);
  }
  const visible = [...groups].flatMap(([name, items]) => collapsed[name] ? [] : items);

  useDismissibleLayer({
    active: Boolean(slash),
    onDismiss: close,
    isInside: target => target instanceof Element && Boolean(target.closest("[data-skill-panel]")),
  });
  useEffect(() => {
    if (index >= visible.length) setIndex(0);
  }, [index, visible.length]);

  const update = (value: string, caret: number) => {
    const match = value.slice(0, caret).match(/^\s*\/([^\s/]*)$/u);
    setSlash(match ? { start: caret - match[1].length - 1, end: caret, query: match[1] } : null);
    setIndex(0);
  };
  const toggle = () => {
    if (slash) return close();
    const caret = textareaRef.current?.selectionStart ?? text.length;
    setSlash({ start: caret, end: caret, query: "", replaceDraft: !group && Boolean(text.trim()) });
    setIndex(0);
  };
  const insert = (option: SlashCommandOption) => {
    if (!slash) return;
    close();
    if (option.id === "stop") { void onInterrupt(); return; }
    const start = group ? textareaRef.current?.selectionStart ?? text.length : slash.start;
    const before = text.slice(0, start);
    const prefix = group && /\S$/u.test(before) ? " " : "";
    const insertion = `${prefix}${option.command} `;
    const next = slash.replaceDraft ? insertion + text.trim() : before + insertion + text.slice(group ? start : slash.end);
    const caret = slash.replaceDraft ? next.length : start + insertion.length;
    setText(next);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(caret, caret);
    });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!slash || !visible.length) return;
    if (event.key === "Enter" && options.some(option => option.command.slice(1).toLocaleLowerCase() === query)) return close();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setIndex(i => (i + step + visible.length) % visible.length);
    } else if (event.key === "Tab" || event.key === "Enter") {
      event.preventDefault();
      insert(visible[index] || visible[0]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  return {
    close, update, onKeyDown,
    menu: <SlashCommandMenu groups={groups} collapsedGroups={collapsed} activeIndex={index}
      onActiveChange={setIndex} onSelect={insert} onToggleGroup={name => {
        setCollapsed(previous => ({ ...previous, [name]: !previous[name] }));
        setIndex(0);
      }} />,
    button: <button className={styles.commandButton} type="button" aria-label="打开技能面板" title="打开技能面板"
      data-skill-panel aria-expanded={Boolean(slash)} aria-haspopup="listbox" onMouseDown={event => event.preventDefault()}
      disabled={disabled} onClick={toggle}><Sparkles aria-hidden="true" /></button>,
  };
}
