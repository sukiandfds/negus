import { useEffect, useState } from 'react';
import { fetchJson } from '../../../shared/api/http';
import type { SlashCommandOption } from './SlashCommandMenu';
import catalog from "../../../../../windows/server/tool-guides/catalog.json";

export const toolOptions = [
  { id: "file", command: "/file", group: "文件", label: "读取附件", detail: "按问题读取并处理已上传文件" },
  ...catalog.filter(option => option.group !== "Skills"),
  { id: "skill", command: "/skill", group: "Skills", label: "使用其他技能", detail: "指定已安装的技能，或按任务选择" },
  { id: "app", command: "/app", group: "Apps", label: "使用 App", detail: "选择当前可用连接器" },
];

export function useNativeSkills(open: boolean, provider = 'current') {
  const [options, setOptions] = useState<SlashCommandOption[]>([]);
  useEffect(() => {
    setOptions([]);
    if (!open) return;
    const abort = new AbortController();
    const url = '/api/codex/skills?' + new URLSearchParams({ provider });
    type Skill = { name: string; description: string; enabled: boolean; panelVisible: boolean; path: string };
    fetchJson<{ items: Skill[] }>(url, abort.signal).then(({ items }) => {
      if (abort.signal.aborted) return;
      // The composer sends $name, not a path. Multiple roots can expose the same command.
      const visible = items.filter(skill => skill.enabled && skill.panelVisible);
      const byName = new Map(visible.map(skill => [skill.name, skill]));
      setOptions(Array.from(byName.values(), skill => ({
        id: 'skill:' + skill.path, command: '$' + skill.name, group: 'Skills',
        label: catalog.find(item => item.command === '$' + skill.name)?.label ?? skill.name, detail: skill.description,
      })));
    }).catch(() => { if (!abort.signal.aborted) setOptions([]); });
    return () => abort.abort();
  }, [open, provider]);
  return options;
}
