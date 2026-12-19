import { useEffect, useState } from 'react';
import { fetchJson, postJson } from '../../shared/api/http';
import { onFeatureChange } from '../../shared/api/projectEvents';
import { recordUse } from '../../shared/api/recordUse';
import type { CodexModel } from '../models/model/types';
import styles from '../settings/SettingsPage.module.css';

type Entry = { name: string; displayName?: string; path?: string; description?: string; enabled: boolean; panelVisible?: boolean };
type Listing = { items: Entry[]; errors?: number };

export function NativeCodexSettings() {
  const [provider, setProvider] = useState('current');
  const [channels, setChannels] = useState(new Map<string, string>());
  const [section, setSection] = useState('skills');
  const [list, setList] = useState<Listing>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const feature = section === 'skills' ? 'codex_skill' : 'codex_experiment';
  useEffect(() => onFeatureChange(name => {
    if (name === feature + '_set') setRefresh(n => n + 1);
  }), [feature]);
  const url = '/api/codex/' + section + '?' + new URLSearchParams({ provider });
  useEffect(() => {
    const abort = new AbortController();
    fetchJson<CodexModel[]>('/api/models', abort.signal).then(models => {
      const names = new Map<string, string>();
      for (const m of models) {
        const id = m.modelProviderId || (m.model.includes('::') ? m.model.split('::')[0] : '');
        if (id && id !== 'current' && m.available !== false) names.set(id, m.providerDisplayName || m.displayName.split(' · ')[0]);
      }
      setChannels(names);
    }).catch(e => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    setList(undefined);
    setError('');
    fetchJson<Listing>(url + '&refresh=1', abort.signal).then(data => {
      if (!abort.signal.aborted) setList(data);
    }).catch(e => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [url, refresh]);
  const toggle = async (item: Entry, change: { enabled?: boolean; panelVisible?: boolean }) => {
    setBusy(true);
    setError('');
    try {
      setList(await postJson<Listing>(url, { path: item.path, name: item.name, ...change }));
    } catch (e) {
      setError(e instanceof Error ? e.message : '更新失败，请刷新');
    } finally { setBusy(false); }
  };
  return <>
    <header className={styles.contentHeader}><div><h1>Codex 原生功能</h1>
      <p>{section === 'skills' ? '“助手可用”沿用所选 Codex 环境；“技能面板显示”只控制输入框的 /skill 列表，保存在 Negus 中；两项都开启才会出现在面板。'
        : 'Beta 开关写入所选 Codex 环境，影响共用此配置的会话，重启后仍生效。'}</p></div></header>
    <div className={styles.formFooter}>
      <select aria-label="Codex 环境" value={provider} disabled={busy} onChange={e => setProvider(e.target.value)}>
        <option value="current">当前 Codex 环境</option>
        {[...channels].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      <select aria-label="功能类别" value={section} disabled={busy} onChange={e => setSection(e.target.value)}>
        <option value="skills">技能</option><option value="experiments">实验功能</option>
      </select>
      <button type="button" disabled={busy} onClick={() => { recordUse(feature + '_list'); setRefresh(n => n + 1); }}>刷新</button>
    </div>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!list && !error && <p role="status">正在读取…</p>}
    {list && <section className={styles.section}>
      <h2>{section === 'skills' ? '技能' : '实验功能'}（{list.items.length}）</h2>
      {!!list.errors && <p role="alert">{list.errors} 条技能加载出错</p>}
      <div className={styles.panel}>{list.items.map(item => <div key={item.path || item.name} className={styles.row}>
        <div style={{ overflowWrap: 'anywhere' }}><strong title={item.path}>{item.displayName || item.name}</strong>
          <div className={styles.feedback}>{item.description}</div></div>
        {section === 'skills' ? <div className={styles.skillSwitches}>
          <label className={styles.switchControl}>
            <span>助手可用</span>
            <input type="checkbox" role="switch" aria-label={`${item.name} 助手可用`} checked={item.enabled}
              disabled={busy} onChange={() => void toggle(item, { enabled: !item.enabled })} />
          </label>
          <label className={styles.switchControl}>
            <span>技能面板显示</span>
            <input type="checkbox" role="switch" aria-label={`${item.name} 技能面板显示`} checked={Boolean(item.panelVisible)}
              disabled={busy} onChange={() => void toggle(item, { panelVisible: !item.panelVisible })} />
          </label>
        </div> : <input type="checkbox" role="switch" aria-label={item.name} checked={item.enabled}
          disabled={busy} onChange={() => void toggle(item, { enabled: !item.enabled })} />}
      </div>)}</div>
    </section>}
  </>;
}
