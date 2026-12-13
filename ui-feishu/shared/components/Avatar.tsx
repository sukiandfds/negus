import type { CSSProperties } from 'react';
import { Bot, BookOpen, Code2, Gauge, Lightbulb, Orbit, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react';

const employeeAvatars = new Map<string, [LucideIcon, string]>([
  ['researcher', [Lightbulb, '#706389']],
  ['developer', [Code2, '#536d86']],
  ['reviewer', [ShieldCheck, '#506f66']],
  ['manager', [Gauge, '#946947']],
  ['grok', [Orbit, '#865e69']],
  ['material-notes', [BookOpen, '#77734f']],
  ['negus-assistant', [Sparkles, '#546f77']],
  ['engineer', [Bot, '#8370d9']],
  ['risk', [Bot, '#ca9950']],
]);

export function Avatar({ name, text, projectRoot, agentId, active = false, pulsing = active, size = '' }: { name: string; text?: string; projectRoot?: string | null; agentId?: string; active?: boolean; pulsing?: boolean; size?: string }) {
  text ||= projectRoot?.split(/[\\/]/).filter(Boolean).at(-1);
  const [Icon, color] = employeeAvatars.get(agentId || '') ?? [Bot, '#4b87b4'];
  return <span data-employee={agentId || undefined} className={`avatar ${size}`} style={{ '--avatar-color': color } as CSSProperties} aria-hidden="true">
    {agentId ? <Icon size={22} strokeWidth={1.8} /> : text ? <span className="avatar-text" title={text} style={{ fontSize: Array.from(text).length <= 2 ? 14 : Array.from(text).length <= 4 || /^[\x00-\x7f]+$/.test(text) ? 10 : 7 }}>{Array.from(text).slice(0, 8).join('')}</span> : name.slice(0, 1) || 'N'}
    {active && <AvatarDot pulsing={pulsing} />}
  </span>;
}

export function AvatarDot({ pulsing }: { pulsing?: boolean }) {
  return <i className={pulsing ? 'pulsing' : undefined} aria-hidden="true" />;
}
