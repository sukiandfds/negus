import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { fetchJson, postJson } from '../../shared/api/http';
import { onFeatureChange } from '../../shared/api/projectEvents';
import { recordUse } from '../../shared/api/recordUse';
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
  const [models, setModels] = useState<string[]>([]);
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
  const select = (next: ProviderDraft) => { setDraft(next); setInitial(JSON.stringify(next)); setModels([]); setError(''); setNotice(''); };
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
      applySnapshot(next); setReady(true);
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
    if ((action === 'load' || action === 'default') && !discard()) return;
    if (action === 'test' && !window.confirm('使用当前配置生成 1 张测试图片，可能产生费用。继续？')) return;
    setBusy(action); setError(''); setNotice('');
    try {
      if (action === 'load') {
        const next = await fetchJson<SettingsSnapshot>(endpoint, AbortSignal.timeout(15000));
        if (!alive.current) return;
        applySnapshot(next); setReady(true);
      } else if (action === 'discover') {
        const result = await postJson<{ models: string[] }>(endpoint, { ...draft, action }, AbortSignal.timeout(20000));
        if (!alive.current) return;
        setModels(result.models); setNotice(result.models.length ? '已找到 ' + result.models.length + ' 个模型，可在模型框中选择或输入。' : '当前 Key 未查询到模型。');
      } else if (action === 'test') {
        const result = await postJson<{ count: number }>(endpoint, { ...draft, action }, AbortSignal.timeout(200000));
        if (alive.current) setNotice('测试成功，已生成并保存 ' + result.count + ' 张图片。');
      } else {
        const next = await postJson<SettingsSnapshot>(endpoint, { ...draft, action, revision: snapshot.revision });
        if (!alive.current) return;
        const selectedId = action === 'save' && !draft.id ? next.configurations.find(item => !snapshot.configurations.some(old => old.id === item.id))?.id : draft.id;
        applySnapshot(next, selectedId); setNotice(action === 'delete' ? '已删除' : '已保存');
      }
    } catch (reason) { if (alive.current) setError(reason instanceof Error ? reason.message : '操作失败'); }
    finally { if (alive.current) setBusy(''); }
  };
  return <>
    <header className={styles.contentHeader}><div><h1>图片生成</h1>
      <p>管理图片生成的供应商、凭证、模型与默认质量</p></div>
      <button className={styles.save} type="button" disabled={!ready || Boolean(busy)} onClick={() => void run('save')}>
        {busy === 'save' ? '保存中…' : '保存配置'}
      </button>
    </header>
    <div className={styles.toolbar}>
      <select aria-label="选择图片配置" disabled={Boolean(busy) || !ready} value={draft.id} onChange={event => {
        if (discard()) select(providerDraft(snapshot.configurations.find(entry => entry.id === event.target.value)));
      }}><option value="">新配置</option>{snapshot.configurations.map(entry => <option key={entry.id} value={entry.id}>{entry.name || '未命名配置'}{entry.id === snapshot.defaultId ? ' · 默认' : ''}</option>)}</select>
      {draft.id && draft.id === snapshot.defaultId ? <span className={styles.badge}><Check size={12} />默认配置</span> : null}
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
    <ProviderFields draft={draft} onChange={change} models={models} disabled={Boolean(busy) || !ready} onDiscover={() => void run('discover')} />
    <footer className={styles.formFooter}>
      <button type="button" disabled={Boolean(busy) || !ready} onClick={() => void run('test')}>{busy === 'test' ? '正在生成测试图片…' : '测试生图'}</button>
      {draft.id && draft.id !== snapshot.defaultId ? <button type="button" disabled={Boolean(busy)} onClick={() => void run('default')}>设为默认配置</button> : null}
      <span>测试会生成 1 张图片，可能产生费用。</span>
    </footer>
    <div className={styles.feedback} role="status">{busy === 'discover' ? '正在查询模型…' : busy === 'load' ? '正在读取配置…' : notice}</div>
  </>;
}
