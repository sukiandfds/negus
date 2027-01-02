import { NetworkChoice } from './NetworkChoice';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, MoreHorizontal, Plus, RefreshCw, Save, X } from 'lucide-react';
import { postJson } from '../../../shared/api/http';
import { useChannelCatalog, type Channel } from '../hooks/useChannelCatalog';
import styles from './ChannelManager.module.css';
import { acceptSavedDefaults, type ModelDefaults, channelProviderId, providerIdForModel, refreshModelDefaults, writeModelDefaults } from '../model/modelDefaults';
import { formatReasoningEffort } from '../model/reasoningEffortLabels';
import { ModelCatalogFeedback } from './ModelCatalogFeedback';
import { updateCatalog, useCatalogRefresh, useModelJob, runModelJob, refreshModelCatalog, type CatalogResult } from '../data/modelCatalogRefresh';
import type { CodexModel } from '../model/types';

export function ChannelManager({ onClose, currentModel, models }: { onClose: () => void; currentModel: string; models: CodexModel[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { channels, managementChannels, load, managed, defaults } = useChannelCatalog(models, currentModel);
  const [selectedEntry, setSelectedEntry] = useState<Channel>();
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState('');
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: Event) => { if (!(event.target as Element)?.closest?.('[data-channel-menu]')) setMenu(''); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setMenu(''); } };
    const close = () => setMenu('');
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape, true);
    window.addEventListener('resize', close);
    dialog.current?.addEventListener('scroll', close);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape, true); window.removeEventListener('resize', close); dialog.current?.removeEventListener('scroll', close); };
  }, [menu]);
  const empty = { id: '', sourceId: '', name: '', baseUrl: '', model: '', reasoningEffort: '', apiKey: '', keyMode: 'clear' };
  const [draft, setDraft] = useState(empty);
  const [initial, setInitial] = useState(JSON.stringify(empty));
  const [pendingDefault, setPendingDefault] = useState<Omit<ModelDefaults, "archivedProviderIds"> | null>(null);
  const [draftChoices, setChoices] = useState<string[]>([]);
  const [capabilities, setCapabilities] = useState<Array<{ model: string; manualEfforts?: string[]; supportedReasoningEfforts: CodexModel['supportedReasoningEfforts'] }>>([]);
  const [testModel, setTestModel] = useState('');
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [emptyResults, setEmptyResults] = useState<CatalogResult[]>([]);
  const [notice, setNotice] = useState('');
  const dirty = editing && !testing && JSON.stringify(draft) !== initial;
  const defaultDirty = Boolean(pendingDefault && (pendingDefault.providerId !== defaults.providerId
    || pendingDefault.model !== defaults.model));
  const currentProvider = providerIdForModel(models, currentModel);
  const matches = (entry: Channel, id: string) => channelProviderId(entry) === id;
  const protectedEntry = Boolean(draft.id && (selectedEntry?.codexInUse || selectedEntry?.isCurrent || selectedEntry?.editable === false));
  const modelOnly = protectedEntry && selectedEntry?.editable === true && selectedEntry.owner === 'shared';
  const changeModel = (model: string) => {
    setTestModel(model);
    if (!testing && (!protectedEntry || modelOnly)) setDraft({ ...draft, model });
  };
  const draftProvider = selectedEntry ? channelProviderId(selectedEntry) : '';
  const sourceChannel = channels.find(channel => channel.id === (draft.id || draft.sourceId));
  const sameEndpoint = sourceChannel?.baseUrl?.replace(/\/$/u, '') === draft.baseUrl.replace(/\/$/u, '');
  const saved = Boolean(editing && sourceChannel && sameEndpoint && draft.keyMode === 'keep');
  const available = saved ? models.filter(m => m.modelProviderId === draftProvider && m.available !== false) : [];
  const choices = saved ? available.map(m => m.model.split('::').at(-1)!) : draftChoices;
  const hints = (saved ? available.find(m => m.model.split('::').at(-1) === draft.model)
    : capabilities.find(m => m.model === draft.model));
  const effortOptions = hints?.supportedReasoningEfforts || [];
  const manual = hints?.manualEfforts || [];
  const generation = useRef(0);
  const [draftPending, setDraftPending] = useState<'' | 'discover' | 'test'>('');
  const catalog = useCatalogRefresh(editing ? draftProvider : '');
  const model = testModel || draft.model;
  const testKey = JSON.stringify(['test', draftProvider, sourceChannel?.version, model]);
  const test = useModelJob(saved ? testKey : '');
  const refreshing = editing && !saved ? draftPending === 'discover' : catalog.pending;

  useEffect(() => {
    generation.current++;
    setDraftPending('');
    setEmptyResults([]);
    return () => { generation.current++; };
  }, [editing, testing, draft.baseUrl, draft.apiKey, draft.keyMode, draft.sourceId, draft.id, model]);
  const resetFeedback = () => { setError(''); setNotice(''); };
  const confirmLeave = () => !(dirty || defaultDirty) || window.confirm('放弃未保存的修改？');
  const close = () => { if (!busy && confirmLeave()) onClose(); };
  useEffect(() => {
    dialog.current?.showModal();
    const unload = (event: BeforeUnloadEvent) => { if (dirty || defaultDirty) event.preventDefault(); };
    window.addEventListener('beforeunload', unload);
    return () => window.removeEventListener('beforeunload', unload);
  }, [dirty, defaultDirty]);
  useEffect(() => { setChoices([]); setCapabilities([]); if (editing) setNotice(''); }, [draft.baseUrl, draft.apiKey, draft.keyMode, draft.sourceId, draft.id]);
  useEffect(() => { if (editing) setNotice(''); }, [testModel, draft.model]);
  const open = (source?: Channel, copy = false, test = false) => {
    if (!confirmLeave()) return;
    setMenu(''); resetFeedback(); setPendingDefault(null);
    const derive = copy || source?.modelKey || (source?.owner && source.owner !== 'shared');
    const next = {
      ...empty, id: derive ? '' : source?.id || '', sourceId: derive ? source?.id || '' : '',
      name: (source?.name || '') + (copy ? ' 副本' : ''),
      baseUrl: source?.baseUrl || '', model: (source?.model || '').split('::').at(-1) || '',
      reasoningEffort: source?.reasoningEffort || '',
      keyMode: source?.hasCredential || source?.configured ? 'keep' : 'clear',
    };
    setSelectedEntry(source); setDraft(next); setInitial(copy ? 'copy' : JSON.stringify(next)); setEditing(true); setTesting(test);
    setTestModel(next.model); setChoices([]);
  };
  const requestBody = () => ({ ...draft, id: draft.id || undefined, sourceId: draft.sourceId || undefined });
  const query = async (action: 'discover' | 'test') => {
    resetFeedback();
    const token = generation.current;
    if (action === 'discover' && (saved || !editing)) {
      await updateCatalog(editing ? draftProvider : '', rows => {
        if (generation.current === token) setEmptyResults(rows);
      });
      if (!editing) {
        try { await Promise.all([load(true), refreshModelDefaults()]); }
        catch (reason) {
          if (generation.current === token) setError(reason instanceof Error ? reason.message : '配置同步失败，请重试');
        }
      }
      return;
    }
    const request = () => postJson<{ models?: string[]; capabilities?: typeof capabilities; notice?: string }>('/api/model-channels',
        { ...requestBody(), action, model: action === 'test' ? testModel || draft.model : draft.model }, AbortSignal.timeout(50000));
    if (saved) {
      await runModelJob(testKey, async () => {
        await request().finally(()=>window.dispatchEvent(new Event("provider-network")));
        return '已通过 · ' + model;
      });
      return;
    }
    setDraftPending(action);
    try {
      const result = await request();
      if (generation.current !== token) return;
      if (action === 'discover') { setChoices(result.models || []); setCapabilities(result.capabilities || []); }
      else setNotice('已通过 · ' + (testModel || draft.model));
    } catch (reason) { if (generation.current === token) setError(reason instanceof Error ? reason.message : '请求失败'); }
    finally { if (generation.current === token) setDraftPending(''); }
  };
  const setDefault = (entry: Channel) => {
    setMenu(''); resetFeedback();
    const providerId = channelProviderId(entry);
    const sameProvider = providerId === defaults.providerId;
    const model = (sameProvider && entry.model) || entry.availableModel || entry.model || '';
    setPendingDefault({ providerId, model: providerId + '::' + model.split('::').at(-1),
      effort: sameProvider ? defaults.effort : entry.reasoningEffort || '' });
  };
  const clearEditor = () => {
    setPendingDefault(null);
    setEditing(false);
    setTesting(false);
    setDraft(empty);
    setInitial(JSON.stringify(empty));
  };
  const save = async () => {
    setBusy(true); resetFeedback();
    try {
      const target = pendingDefault;
      let syncFailed = false, defaultsSyncFailed = false;
      if (editing && dirty) {
        const result = await postJson<{ id: string; syncFailed?: boolean; defaults?: ModelDefaults; defaultsSyncFailed?: boolean }>('/api/model-channels', modelOnly
          ? { action: 'saveDefaultModel', id: draft.id, model: draft.model, expectedVersion: selectedEntry?.version } : requestBody());
        syncFailed = Boolean(result.syncFailed);
        defaultsSyncFailed = Boolean(result.defaultsSyncFailed);
        if (result.defaults) acceptSavedDefaults(result.defaults);
        setDraft(value => ({ ...value, id: result.id, sourceId: '', apiKey: '', keyMode: value.keyMode === 'clear' ? 'clear' : 'keep' }));
        try { await load(true, true); } catch { syncFailed = true; }
        window.dispatchEvent(new CustomEvent('negus-channels-updated', { detail: {
          providerId: 'ccswitch_' + result.id, channelsLoaded: !syncFailed,
        } }));
      }
      if (target) {
        if (!managed) throw new Error('保存默认配置需要更新后端');
        await writeModelDefaults(target);
      }
      clearEditor();
      if (defaultsSyncFailed) setError('配置已保存，全局默认模型同步失败。请检查默认配置文件和写入权限后重新设置默认配置。');
      else setNotice(syncFailed ? '已保存；同步失败，请刷新配置后查看。' : '已保存');
    } catch (reason) { setError(reason instanceof Error ? reason.message : '保存失败'); }
    finally { setBusy(false); }
  };
  const remove = async (entry: Channel) => {
    setMenu('');
    if (!window.confirm('删除「' + entry.name + '」？')) return;
    setBusy(true); resetFeedback();
    try {
      await postJson('/api/model-channels', { action: 'delete', id: entry.id });
      await Promise.all([load(true, true), refreshModelDefaults()]);
      window.dispatchEvent(new CustomEvent('negus-channels-updated', { detail: { channelsLoaded: true } }));
      setNotice('已删除');
    } catch (reason) { setError(reason instanceof Error ? reason.message : '删除失败'); }
    finally { setBusy(false); }
  };
  const back = () => { if (confirmLeave()) { clearEditor(); resetFeedback(); } };
  return createPortal(<dialog ref={dialog} className={styles.dialog} onCancel={event => { event.preventDefault(); close(); }}>
    <header><button type="button" aria-label="返回" disabled={busy} onClick={editing ? back : close}><ArrowLeft size={18} /></button>
      <h2>{editing ? testing ? '测试配置' : draft.id ? '编辑配置' : '添加配置' : '配置'}</h2>
      <button type="button" aria-label="关闭" disabled={busy} onClick={close}><X size={18} /></button></header>
    <div className={styles.toolbar}><span>{editing ? draft.name : managementChannels.length + ' 个配置'}</span>
      <button type="button" title="添加配置" aria-label="添加配置" disabled={busy} onClick={() => open()}><Plus size={18} /></button>
      <button type="button" title="刷新配置" aria-label="刷新配置" aria-busy={refreshing} disabled={busy || refreshing || !!draftPending} onClick={() => void query('discover')}><RefreshCw size={18} /></button>
      <button type="button" title="保存" aria-label="保存" aria-busy={busy} disabled={busy || (!dirty && !defaultDirty)} onClick={() => void save()}><Save size={18} /></button>
    </div>
    {emptyResults.length ? <ModelCatalogFeedback results={emptyResults} onClose={() => setEmptyResults([])}
      onDeleted={() => { void load(true).catch(() => {}); void refreshModelCatalog().catch(() => {}); void refreshModelDefaults().catch(() => {}); }} /> : null}
    {busy ? <small role="status">正在保存更改…</small> : null}
    {refreshing ? <small role="status">正在刷新模型…</small> : null}
    {(!editing || saved) && catalog.error ? <p role="alert" className={styles.error}>{catalog.error}</p> : null}
    {!editing ? <div className={styles.channels}>{managementChannels.map(entry => {
      const active = Boolean(currentModel) && matches(entry, currentProvider);
      const isDefault = matches(entry, pendingDefault?.providerId || defaults.providerId);
      return <div key={entry.id} className={styles.channel} >
        <div className={styles.channelInfo}><div className={styles.nameRow}><strong>{entry.name}</strong>
          {entry.owner === 'builtin' ? <span className={styles.badge}>Negus 内建</span> : null}
          {entry.codexInUse ? <span className={styles.badge}>ccswitch供codex使用中</span> : entry.isCurrent ? <span className={styles.badge}>CC Switch 占用中</span> : null}
          {isDefault ? <span className={styles.badge}>默认配置</span> : null}</div>
          <small>{entry.availableModel?.split('::').at(-1) || '无可用模型'}</small>
          <details><summary>模型目录</summary>{models.filter(m => m.modelProviderId === channelProviderId(entry))
            .map(m => <small key={m.model}>{m.model.split('::').at(-1)} {m.supportedReasoningEfforts.map(e => formatReasoningEffort(e.reasoningEffort)).join(' / ')}</small>)}</details></div>
        {entry.priceRatio !== undefined ? <span className={styles.ratio} title={entry.priceGroup}>{entry.priceRatio.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 20 })}×</span> : null}
        <div className={styles.actions} data-channel-menu>
          <button type="button" className={styles.iconButton} aria-label={'操作 ' + entry.name} aria-expanded={menu === entry.id} disabled={busy} onClick={event => { const box = event.currentTarget.getBoundingClientRect(); setMenuPosition({ left: Math.max(8, Math.min(box.right - 144, window.innerWidth - 152)), top: Math.max(8, Math.min(box.bottom + 4, window.innerHeight - 202)) }); setMenu(menu === entry.id ? '' : entry.id); }}><MoreHorizontal size={18} /></button>
          {menu === entry.id ? <div className={styles.actionMenu} style={menuPosition} role="menu">
            <button role="menuitem" onClick={() => open(entry)}>编辑</button>
            <button role="menuitem" onClick={() => open(entry, true)}>复制</button>
            <button role="menuitem" disabled={managed && !entry.availableModel} onClick={() => setDefault(entry)}>设为默认</button>
            <button role="menuitem" onClick={() => open(entry, false, true)}>测试配置</button>
            <button role="menuitem" className={styles.danger} disabled={active || entry.codexInUse || entry.isCurrent || Boolean(entry.modelKey) || Boolean(entry.owner && entry.owner !== 'shared')} title={active || entry.isCurrent ? '正在使用的配置暂不删除' : undefined} onClick={() => void remove(entry)}>删除</button>
          </div> : null}
        </div>
      </div>;
    })}</div> : <>
      <fieldset disabled={busy}>
        {!testing ? <>
          <label>名称<input maxLength={160} value={draft.name} disabled={protectedEntry} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
          <label>API 地址<input value={draft.baseUrl} disabled={protectedEntry} placeholder="https://example.com/v1" onChange={e => setDraft({ ...draft, baseUrl: e.target.value })} /></label>
          <label>API Key{draft.keyMode === 'keep' ? <div className={styles.keyRow}>
            <span>•••••••• · 已保存</span><button type="button" disabled={protectedEntry} onClick={() => setDraft({ ...draft, keyMode: 'replace', apiKey: '' })}>修改</button>
            <button type="button" disabled={protectedEntry} onClick={() => setDraft({ ...draft, keyMode: 'clear', apiKey: '' })}>清空</button>
          </div> : <input type="password" autoComplete="new-password" disabled={protectedEntry} value={draft.apiKey} onChange={e => setDraft({ ...draft, apiKey: e.target.value, keyMode: e.target.value ? 'replace' : 'clear' })} />}</label>
        </> : null}
        {!saved ? <button type="button" disabled={!!draftPending} onClick={() => void query('discover')}>查询模型</button> : null}
        {draft.id && selectedEntry && !testing ? <NetworkChoice key={draft.id} id={channelProviderId(selectedEntry)} /> : null}
        {choices.length > 0 ? <label>可选模型<select aria-label="查询到的模型" value="" onChange={e => {
          if (!e.target.value) return;
          changeModel(e.target.value);
        }}><option value="">已找到 {choices.length} 个模型 · 请选择</option>{choices.map(model => <option key={model} value={model}>{model}</option>)}</select></label> : null}
        {!testing ? <>
          <label>默认模型<input disabled={protectedEntry && !modelOnly} value={draft.model} placeholder={modelOnly ? '填写模型名称' : '可不填'} onChange={e => changeModel(e.target.value)} /></label>
          <label>默认思考等级<select disabled={protectedEntry} value={draft.reasoningEffort} onChange={e => setDraft({ ...draft, reasoningEffort: e.target.value })}>
            <option value="">{effortOptions.length ? '自动' : '自动（可选档位尚未确认）'}</option>
            {draft.reasoningEffort && !manual.includes(draft.reasoningEffort) && !effortOptions.some(e => e.reasoningEffort === draft.reasoningEffort) ? <option value={draft.reasoningEffort}>{draft.reasoningEffort} · 未确认</option> : null}
            {manual.map(value => <option key={value} value={value}>{formatReasoningEffort(value)} · 未确认</option>)}
            {effortOptions.map(e => <option key={e.reasoningEffort} value={e.reasoningEffort}>{formatReasoningEffort(e.reasoningEffort)}</option>)}
          </select></label>
        </> : <label>测试模型<input value={testModel} placeholder="选择或填写模型" onChange={e => setTestModel(e.target.value)} /></label>}
        <button type="button" disabled={test?.pending || !!draftPending} onClick={() => void query('test')}>测试{testModel || draft.model ? ' · ' + (testModel || draft.model) : '模型'}</button>
        <small>测试会产生少量用量。</small>
        {test?.pending || draftPending === 'test' ? <small role="status">正在测试 {model}…</small> : null}
        {test?.notice ? <small role="status">{test.notice}</small> : null}
        {test?.error ? <small role="alert" className={styles.error}>{test.error}</small> : null}
      </fieldset>
      {protectedEntry && !testing ? <p>{modelOnly ? '此配置可修改连接方式和默认模型。' : '此配置受保护。'}<button type="button" disabled={busy} onClick={() => open(selectedEntry, true)}>复制后修改</button></p> : null}
    </>}
    {error ? <p role="alert" className={styles.error}>{error}</p> : null}
    {notice ? <p role="status">{notice}</p> : null}
  </dialog>, document.body);
}
