import { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { Image, Puzzle } from 'lucide-react';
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

class PluginBoundary extends Component<{ children: ReactNode; onBack: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <button onClick={this.props.onBack}>插件加载失败，返回消息</button>
      : this.props.children;
  }
}

export function PluginPage({ section, onBack }: { section: string; onBack: () => void }) {
  const plugin = plugins.find(item => item.id === section);
  if (!plugin) return null;
  return <PluginBoundary onBack={onBack}>
    <Suspense fallback={<span>正在加载{plugin.name}…</span>}>
      <plugin.Page onBack={onBack} recordUse={recordUse} />
    </Suspense>
  </PluginBoundary>;
}
