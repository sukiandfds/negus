import { lazy, type ComponentType } from 'react';
import { Image, Puzzle } from 'lucide-react';
import { LazyPage } from '../shared/components/LazyPage';
import { recordUse } from '../shared/shared/api/recordUse';

type PageProps = { onBack: () => void; recordUse: typeof recordUse };
type Entry = { default: ComponentType<PageProps> };
declare const __PLUGINS__: Array<{
  id: string; view: string; name: string; icon: string; load: 'startup' | 'idle' | 'demand';
}>;

const pages = import.meta.glob<Entry>('../../negus-plugins/*/frontend/index.tsx');
export const plugins = __PLUGINS__.flatMap(({ id, view, name, icon, load }) => {
  const open = pages[`../../negus-plugins/${id}/frontend/index.tsx`];
  if (!open) return [];
  const preload = () => void open().catch(error => console.warn(name, error));
  if (load === 'startup') preload();
  if (load === 'idle') {
    const schedule = () => window.requestIdleCallback ? window.requestIdleCallback(preload) : setTimeout(preload, 1000);
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });
  }
  return [{ id: `plugin:${id}` as const, view, name, Icon: icon === 'Image' ? Image : Puzzle, Page: lazy(open) }];
});

export const pluginSection = (view: string) => plugins.find(plugin => plugin.view === view)?.id;

export function PluginPage({ section, onBack }: { section: string; onBack: () => void }) {
  const plugin = plugins.find(item => item.id === section);
  if (!plugin) return null;
  return <LazyPage name={plugin.name} onBack={onBack}>
    <plugin.Page onBack={onBack} recordUse={recordUse} />
  </LazyPage>;
}
