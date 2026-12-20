import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { fetchJson, postJson } from '../../shared/api/http';
import { onFeatureChange } from '../../shared/api/projectEvents';
import { recordUse } from '../../shared/api/recordUse';
import { ConfigurationSelect } from '../models/components/ModelSelect';
import { ProviderFields } from './SettingsFields';
import { providerDraft, type ProviderDraft, type SettingsSnapshot } from './settingsTypes';
import styles from '../settings/SettingsPage.module.css';

const endpoint = '/api/settings/image-generation';
const blankSnapshot: SettingsSnapshot = { revision: '', defaultId: '', configurations: [] };
const initialProvider = () => ({
  ...providerDraft(),
  name: '流光绘境',
  website: 'https://api.happyevering.xyz',
  baseUrl: 'https://api.happyevering.xyz/v1',
  model: 'gpt-image-2',
});

export function ImageSettings({ onDirty }: { onDirty: (dirty: boolean) => void }) {
  const [snapshot, setSnapshot] = useState(blankSnapshot);
  const [draft, setDraft] = useState<ProviderDraft>(initialProvider);
  const [initial, setInitial] = useState('');
  const discovery = useRef<AbortController | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const active = snapshot.configurations.find(item => item.id === snapshot.defaultId);
  const saved = snapshot.configurations.find(item => item.id === draft.id);
  const canUse = Boolean(draft.baseUrl.trim() && draft.model.trim() &&
    (draft.groupKeyMode === 'keep' || (draft.groupKeyMode === 'replace' && draft.groupKey.trim())));
  const [busy, setBusy] = useState('');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [outdated, setOutdated] = useState(false);
  useEffect(() => onFeatureChange(name => {
    if (['image_config_update','image_config_select','image_config_delete'].includes(name)) setOutdated(true);
  }), []);
  const alive = useRef(true);
  const dirty = Boolean(initial) && JSON.stringify(draft) !== initial;
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => {
    if (!saved?.hasGroupKey || draft.groupKeyMode !== 'keep' || draft.baseUrl !== saved.baseUrl) return;
    const abort = new AbortController();
    discovery.current = abort;
    void postJson<{ models: string[] }>(endpoint, { action: 'discover', id: saved.id, groupKeyMode: 'keep' }, AbortSignal.any([abort.signal, AbortSignal.timeout(20000)]))
      .then(result => { if (!abort.signal.aborted) setModels(result.models); })
      .catch(reason => { if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : '模型读取失败'); });
    return () => abort.abort();
  }, [saved, draft.groupKeyMode, draft.baseUrl]);
  const select = (next: ProviderDraft) => {
    if (next.id !== draft.id || next.baseUrl !== draft.baseUrl || draft.groupKeyMode !== 'keep') setModels([]);
    setDraft(next); setInitial(JSON.stringify(next)); setError(''); setNotice(''); };
  const applySnapshot = (next: SettingsSnapshot, selectedId = draft.id) => {
    setSnapshot(next);
    const entry = next.configurations.find(item => item.id === selectedId)
      || next.configurations.find(item => item.id === next.defaultId) || next.configurations[0];
    select(entry ? providerDraft(entry) : initialProvider());
  };
  useEffect(() => {
    alive.current = true;
    const abort = new AbortController();
    setBusy('load');
    void fetchJson<SettingsSnapshot>(endpoint, abort.signal).then(next => {
      if (!alive.current) return;
      applySnapshot(next, next.defaultId); setReady(true);
    }).catch(reason => { if (alive.current && !abort.signal.aborted) setError(reason instanceof Error ? reason.message : '读取失败'); })
      .finally(() => { if (alive.current) setBusy(''); });
    return () => { alive.current = false; abort.abort(); onDirty(false); };
  }, []);
  const discard = () => !dirty || window.confirm('放弃未保存的修改？');
  useEffect(() => {
    if (!outdated || busy) return;
    if (dirty) {
      setNotice('图片配置已有更新。请先保留您的修改，再刷新配置。');
      return;
    }
    setOutdated(false);
    void run('load');
  }, [outdated, busy, dirty]);
  const change = (next: ProviderDraft) => {
    if (next.baseUrl !== draft.baseUrl || next.groupKey !== draft.groupKey || next.groupKeyMode !== draft.groupKeyMode) setModels([]);
    setDraft(next); setNotice(''); setError('');
  };
  const run = async (action: 'save' | 'discover' | 'test' | 'delete' | 'default' | 'load') => {
    if (busy) return;
    if (action === 'delete' && !window.confirm('删除「' + (draft.name || '未命名配置') + '」？')) return;
    if (action === 'load' && !discard()) return;
    if (action === 'test' && !window.confirm('使用表单中的模型和质量（含未保存的修改）生成 1 张测试图片，可能产生费用。继续？')) return;
    setBusy(action); setError(''); setNotice('');
    try {
      if (action === 'load') {
        const next = await fetchJson<SettingsSnapshot>(endpoint, AbortSignal.timeout(15000));
        if (!alive.current) return;
        applySnapshot(next, next.defaultId); setReady(true);
      } else if (action === 'discover') {
        discovery.current?.abort();
        const result = await postJson<{ models: string[] }>(endpoint, { ...draft, action }, AbortSignal.timeout(20000));
        if (!alive.current) return;
        setModels(result.models); setNotice(result.models.length ? '已找到 ' + result.models.length + ' 个模型，请选择模型。' : '当前 Key 未查询到模型。');
      } else if (action === 'test') {
        const result = await postJson<{ count: number }>(endpoint, { ...draft, action }, AbortSignal.timeout(200000));
        if (alive.current) setNotice('测试成功，已生成并保存 ' + result.count + ' 张图片。');
      } else {
        const next = await postJson<SettingsSnapshot>(endpoint, { ...draft, action: action === 'default' ? 'save' : action, activate: action === 'default', revision: snapshot.revision });
        if (!alive.current) return;
        const selectedId = action === 'default' ? next.defaultId : action === 'save' && !draft.id ? next.configurations.find(item => !snapshot.configurations.some(old => old.id === item.id))?.id : draft.id;
        applySnapshot(next, selectedId); setNotice(action === 'delete' ? '已删除' : action === 'default' ? '已保存并启用' : '已保存');
      }
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : '操作失败'); }
    finally { if (alive.current) setBusy(''); }
  };
  return <>
    <header className={styles.contentHeader}><div><h1>图片生成</h1>
      <p>当前生效 · {active ? [active.name, active.model, active.quality || '自动质量'].join(' · ') : '未选择配置'}</p></div>
      <button className={styles.save} type="button" disabled={!ready || Boolean(busy) || !canUse} onClick={() => void run('default')}>
        {busy === 'default' ? '保存中…' : '保存并使用'}
      </button>
    </header>
    <div className={styles.toolbar}>
      <ConfigurationSelect label="选择图片配置" value={draft.id} disabled={Boolean(busy) || !ready}
        allowNew empty="新配置" options={snapshot.configurations.map(entry => ({
          id: entry.id, name: (entry.name || '未命名配置') + (entry.id === snapshot.defaultId ? ' · 默认' : '') + (!entry.hasGroupKey ? ' · 缺分组 Key' : ''),
        }))}
        onChange={id => { if (discard()) select(providerDraft(snapshot.configurations.find(entry => entry.id === id))); }} />
      {draft.id && draft.id === snapshot.defaultId && !dirty ? <span className={styles.badge}><Check size={12} />默认配置</span> : null}
      <div className={styles.tools}>
        <button type="button" title="添加配置" aria-label="添加配置" disabled={Boolean(busy) || !ready} onClick={() => { if (discard()) select(providerDraft()); }}><Plus size={17} /></button>
        <button type="button" title="复制配置" aria-label="复制配置" disabled={Boolean(busy) || !draft.id} onClick={() => {
          if (discard()) { select(providerDraft(snapshot.configurations.find(entry => entry.id === draft.id), true)); setInitial('copy'); }
        }}><Copy size={17} /></button>
        <button type="button" title="刷新配置" aria-label="刷新配置" disabled={Boolean(busy)} onClick={() => { recordUse('image_config_list'); void run('load'); }}><RefreshCw size={17} /></button>
        <button type="button" title="删除配置" aria-label="删除配置" disabled={Boolean(busy) || !draft.id} onClick={() => void run('delete')}><Trash2 size={17} /></button>
      </div>
    </div>
    {error ? <p className={styles.error} role="alert">{error}</p> : null}
    {ready && (!canUse || dirty || draft.id !== snapshot.defaultId) ? <p role="status">{canUse
      ? '点击“保存并使用”后，新生图任务使用当前选择。'
      : '请填写 API 地址、分组 Key 和模型后启用。'}</p> : null}
    <ProviderFields draft={draft} onChange={change} models={models} disabled={Boolean(busy) || !ready} onDiscover={() => void run('discover')} />
    <footer className={styles.formFooter}>
      <button type="button" disabled={Boolean(busy) || !ready || !canUse} onClick={() => void run('test')}>{busy === 'test' ? '正在生成测试图片…' : '测试生图'}</button>
      {(!draft.id || draft.id !== snapshot.defaultId) ? <button type="button" disabled={!ready || Boolean(busy)} onClick={() => void run('save')}>仅保存配置</button> : null}
      <span>测试会生成 1 张图片，可能产生费用。</span>
    </footer>
    <div className={styles.feedback} role="status">{busy === 'discover' ? '正在查询模型…' : busy === 'load' ? '正在读取配置…' : notice}</div>
  </>;
}
