import type { Tone } from './SmallTag';
import './morandi.css';
import { Bot, BookOpen, Code2, Gauge, Lightbulb, Orbit, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react';

const employeeAvatars = new Map<string, [LucideIcon, Tone]>([
  ['researcher', [Lightbulb, 'violet']],
  ['developer', [Code2, 'blue']],
  ['reviewer', [ShieldCheck, 'sage']],
  ['manager', [Gauge, 'ochre']],
  ['grok', [Orbit, 'rose']],
  ['material-notes', [BookOpen, 'slate']],
  ['negus-assistant', [Sparkles, 'sage']],
  ['engineer', [Bot, 'violet']],
  ['risk', [Bot, 'ochre']],
]);

export function Avatar({ name, text, projectRoot, agentId, active = false, pulsing = active, size = '' }: { name: string; text?: string; projectRoot?: string | null; agentId?: string; active?: boolean; pulsing?: boolean; size?: string }) {
  const project = text?.trim() || projectRoot?.split(/[\\/]/).filter(Boolean).at(-1);
  const label = project ? Array.from(project).slice(0, 8).join('') : Array.from(name.trim())[0]?.toUpperCase() || 'N';
  const [Icon, tone] = employeeAvatars.get(agentId || '') ?? [Bot, 'blue'];
  return <span data-employee={agentId || undefined} className={`avatar ${size}`} data-morandi={agentId ? tone : undefined} aria-hidden="true">
    {agentId ? <Icon size={22} strokeWidth={1.8} /> : <span className="avatar-text" title={project}>{label}</span>}
    {active && <AvatarDot pulsing={pulsing} />}
  </span>;
}

export function AvatarDot({ pulsing }: { pulsing?: boolean }) {
  return <i className={pulsing ? 'pulsing' : undefined} aria-hidden="true" />;
}
