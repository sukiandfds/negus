import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { fetchJson, postJson } from '../../shared/api/http';
import { observeProjectStream, onFeatureChange } from '../../shared/api/projectEvents';

type Evidence = { id: string; title: string; type: string; state?: string; version?: string; href?: string; truncated?: boolean };
type Result = { id: string; at: string; text: string; evidence: Evidence[]; taskId?: string; verified?: boolean; artifact?: { id: string; name: string; href: string } };
type Item = {
  id: string; project: string; goal: string; state: string; running: boolean; nextAt?: string;
  lastCheckAt?: string; memory: string; error?: string; taskId?: string; originHref?: string;
  approval?: { state: string };
  source: { actor: string }; scope: { delegation: boolean; saveArtifact?: boolean; files: string[]; publicRefs?: string[] };
  plan: { intervalMinutes?: number; watchChanges: boolean };
  decisions: { at: string; reason: string; model: string; evidence: Evidence[] }[];
  results: Result[]; notes: { at: string; text: string }[];
};
type Catalog = { items: Item[]; projects: { id: string; name: string }[]; dailyCalls?: { perItem: number; total: number } };
const states: Record<string, string> = {
  active: '持续跟进', waiting: '等待您处理', paused: '已暂停', stopped: '已停止', completed: '已完成', revoked: '授权已撤销',
};
const when = (value?: string) => value ? new Date(value).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }) : '';

export function OngoingDot({ ready, onOrigin }: { ready: boolean; onOrigin: (href: string) => void }) {
  const [catalog, setCatalog] = useState<Catalog>({ items: [], projects: [] });
  const [error, setError] = useState('');
  const [project, setProject] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState('');
  const [noteFor, setNoteFor] = useState('');
  const [schedule, setSchedule] = useState('change');
  const [delegate, setDelegate] = useState(false);
  const request = useRef<{ payload: string; id: string } | undefined>(undefined);
  const reload = useRef(() => {});
  useEffect(() => {
    const controller = new AbortController();
    let sequence = 0;
    const load = async () => {
      const key = ++sequence;
      try {
        const value = await fetchJson<Catalog>('/api/dot/ongoing', controller.signal);
        if (controller.signal.aborted || key !== sequence) return;
        setCatalog(value);
        setProject(old => value.projects.some(p => p.id === old) ? old : value.projects[0]?.id || '');
        setError('');
      } catch (reason) {
        if (!controller.signal.aborted && key === sequence) setError(reason instanceof Error ? reason.message : '事项读取失败，请刷新重试。');
      }
    };
    reload.current = load;
    void load();
    const stream = observeProjectStream();
    stream.onopen = () => void load();
    stream.onmessage = e => {
      try {
        const event = JSON.parse(e.data);
        if (event.type === 'feature_changed' && event.feature === 'dot_ongoing') void load();
      } catch { /* Ignore malformed event data. */ }
    };
    const unwatch = onFeatureChange(feature => { if (feature === 'dot_ongoing') void load(); });
    return () => { controller.abort(); stream.close(); unwatch(); };
  }, []);

  async function submit(input: Record<string, unknown>, target: string) {
    setBusy(target);
    const payload = JSON.stringify(input);
    request.current = request.current?.payload === payload ? request.current : { payload, id: crypto.randomUUID() };
    try {
      await postJson('/api/dot/ongoing', { ...input, requestId: request.current.id });
      request.current = undefined;
      setError('');
      reload.current();
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '提交失败，请重试。');
      return false;
    } finally { setBusy(''); }
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const first = String(fields.get('first') || '');
    const selected = fields.getAll('documents').filter((f): f is File => f instanceof File && !!f.name);
    const publicRefs = String(fields.get('publicRefs') || '').trim().split(/\s+/).filter(Boolean);
    if (selected.length > 6 || publicRefs.length > 3) return setError('每项最多选择 6 份文件和 3 个网页。');
    setBusy('create');
    try {
      const documents = await Promise.all(selected.map(async file => {
        if (file.size > 26_000) throw Error(file.name + ' 过长，请选取 6500 字以内的内容。');
        let text;
        try { text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); }
        catch { throw Error(file.name + ' 读取失败，请选择 UTF-8 文本。'); }
        if (!text.trim() || text.length > 6500) throw Error(file.name + ' 需要 1 到 6500 字的文本。');
        return { name: file.name, text };
      }));
      if (await submit({ operation: 'create', project, goal: fields.get('goal'),
        ...(first ? { startsAt: new Date(first).toISOString() } : {}),
        ...(schedule === 'cycle' ? { intervalMinutes: Number(fields.get('cycle')) } : {}),
        watchChanges: schedule !== 'once', delegation: delegate, saveArtifact: Boolean(fields.get('saveArtifact')), documents, publicRefs,
      }, 'create')) {
        setShow(false);
        setDelegate(false);
        setSchedule('change');
      }
    } catch (reason) {
      setBusy('');
      setError(reason instanceof Error ? reason.message : '读取失败，请重新选择文件。');
    }
  }
  const control = (item: Item, action: string, note?: string) =>
    submit({ operation: 'control', project: item.project, item: item.id, action, ...(note ? { note } : {}) }, item.id);
  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOrigin(event.currentTarget.href);
  }
  return <section className="dot-ongoing dot-section" aria-label="持续事项">
    <div className="dot-briefing-bar">
      <div><h2>持续事项</h2><span>离开页面后，助理仍会按约定检查并把成果带回原对话。</span></div>
      <div className="dot-controls">
        <button type="button" onClick={() => setShow(old => !old)} aria-expanded={show}>{show ? '收起交办' : '新建持续事项'}</button>
        <button type="button" onClick={() => reload.current()} aria-label="刷新持续事项">刷新</button>
      </div>
    </div>
    {error && <p className="dot-error" role="alert">{error}</p>}
    {show && <form className="dot-ongoing-form" onSubmit={event => void create(event)}>
      <label>要持续负责什么？<textarea name="goal" required maxLength={2400} rows={3} /></label>
      <label>授权项目<select value={project} onChange={event => setProject(event.target.value)} required>
        {catalog.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      <div className="dot-ongoing-fields">
        <label>何时检查<select value={schedule} onChange={event => setSchedule(event.target.value)}>
          <option value="change">项目有变化时</option><option value="once">一次</option><option value="cycle">定期及有变化时</option>
        </select></label>
        <label>首次检查（留空为立即）<input name="first" type="datetime-local" /></label>
        {schedule === 'cycle' && <label>检查间隔（分钟）<input name="cycle" type="number" min={15} max={43200} defaultValue={1440} required /></label>}
      </div>
      <details><summary>添加文件或公开网页</summary>
        <label>添加到所选项目（最多 6 份，每份 6500 字）<input name="documents" type="file" multiple accept=".txt,.md,.csv,.json,.xml" /></label>
        <label>公开网页（每行一个，最多 3 个）<textarea name="publicRefs" rows={2} placeholder="https://…" /></label>
        <p className="dot-hint">交办时保存文件。助理工作时读取指定网页的公开文本，如需定时查网页，请选择定期检查。</p>
      </details>
      <label className="dot-ongoing-check"><input name="delegation" type="checkbox" checked={delegate} onChange={event => setDelegate(event.target.checked)} />允许助理创建后台草稿任务</label>
      {delegate && <label className="dot-ongoing-check"><input name="saveArtifact" type="checkbox" />把核验通过的草稿保存为项目成果</label>}
      <p className="dot-hint">{ready ? '助理可读取该项目的任务与成果。对外或修改操作需要您另行确认。' : '先点“和助理说说”打开原对话，再交办。'}</p>
      {catalog.dailyCalls && <p className="dot-hint">按现有渠道消耗模型额度。每日每项最多 {catalog.dailyCalls.perItem} 次，全部事项合计 {catalog.dailyCalls.total} 次。达到上限后顺延。</p>}
      <div className="dot-card-actions"><button type="submit" disabled={Boolean(busy) || !ready || !project}>交办事项</button></div>
    </form>}
    {!catalog.items.length && <p className="dot-empty">还没有持续事项。您也可以在原助理对话里用自然语言交办。</p>}
    <ul>{catalog.items.map(item => {
      const closed = ['stopped', 'revoked', 'completed'].includes(item.state);
      const latest = item.results.at(-1);
      return <li className="dot-card" key={item.id}>
        <div className="dot-card-kicker">{item.running ? '后台正在处理' : states[item.state] || item.state}</div>
        <h3>{item.goal}</h3>
        <p className="dot-card-meta">{catalog.projects.find(p => p.id === item.project)?.name}
          <span>{item.source.actor === 'user' ? '我' : item.source.actor}交办</span>
          <span>{item.nextAt ? '下次检查 ' + when(item.nextAt) : item.lastCheckAt ? '上次检查 ' + when(item.lastCheckAt) : ''}</span>
        </p>
        {item.error && <p role="status" className="dot-error">{item.error}</p>}
        {latest && <><h4>最新成果</h4><p className="dot-ongoing-text">{latest.text}</p>{latest.artifact && <a href={latest.artifact.href} download={latest.artifact.name}>下载项目成果</a>}</>}
        {(item.results.length || item.decisions.length || item.notes.length) > 0 && <details>
          <summary>进展、成果和依据</summary>
          <p>范围：{item.scope.saveArtifact ? '项目读取、后台草稿和保存项目成果' : item.scope.delegation ? '项目读取和后台草稿' : '项目读取和草稿'}</p>
          {item.memory && <p className="dot-ongoing-text">{item.memory}</p>}
          {item.results.slice(0, -1).reverse().map(result => <div key={result.id}>
            <time>{when(result.at)}</time><p className="dot-ongoing-text">{result.text}</p>{result.artifact && <a href={result.artifact.href} download={result.artifact.name}>下载项目成果</a>}
          </div>)}
          {item.decisions.slice().reverse().map(d => <div key={d.at}>
            <p className="dot-ongoing-text">{when(d.at)} · {d.reason}</p>
            {d.evidence.map(e => <p key={e.id} className="dot-ongoing-text">
              {e.type === 'web' ? <a href={e.href} rel="noreferrer" target="_blank">{e.title}</a> :
                e.href ? <a href={e.href} onClick={open}>{e.title}</a> : e.title}
              {e.truncated ? ' · 已节选' : e.type === 'file' ? ' · 项目文件' : e.type !== 'web' && ' · ' + (e.state || e.version || e.id)}
            </p>)}
          </div>)}
          {item.notes.map((note, i) => <p key={i}>补充：{note.text}</p>)}
          {item.taskId && <p>后台任务编号：{item.taskId}</p>}
        </details>}
        <div className="dot-card-actions">
          {item.originHref && <a href={item.originHref} onClick={open}>回到原对话</a>}
          {item.approval?.state === 'pending' && <a href={'/?view=settings&settings=external&project=' + encodeURIComponent(item.project)}>打开本人确认</a>}
          {!closed && <>
            <button type="button" disabled={Boolean(busy)} onClick={() => setNoteFor(old => old === item.id ? '' : item.id)}>补充指示</button>
            {item.state === 'paused' || item.state === 'waiting' && item.approval?.state !== 'pending'
              ? <button type="button" disabled={Boolean(busy)} onClick={() => void control(item, 'resume')}>恢复</button>
              : <button type="button" disabled={Boolean(busy)} onClick={() => void control(item, 'pause')}>暂停</button>}
            <button type="button" disabled={Boolean(busy)} onClick={() => void control(item, 'stop')}>停止</button>
          </>}
        </div>
        {noteFor === item.id && !closed && <form className="dot-ongoing-form" onSubmit={event => {
          event.preventDefault();
          const note = String(new FormData(event.currentTarget).get('note') || '');
          void control(item, 'instruct', note).then(ok => { if (ok) setNoteFor(''); });
        }}>
          <label>新的指示<textarea name="note" required maxLength={2000} rows={2} /></label>
          <div className="dot-card-actions"><button type="submit" disabled={Boolean(busy)}>保存指示</button></div>
        </form>}
      </li>;
    })}</ul>
  </section>;
}
