import { useState } from 'react';
import { useOpenDialog } from '../../../shared/hooks/useOpenDialog';
import { localDay } from '../../../shared/format/dateTime';
import styles from '../../conversations/components/ConversationActions.module.css';
import type { Conversation, ConversationState } from '../model/workspaceTypes';

export const canDelete = (row:Conversation) => !!row.threadId && !row.kind && !row.roomId && !row.main && !row.pending;
const flatten = (rows:Conversation[]): Conversation[] => rows.flatMap(row=>[row,...flatten(row.children || [])]);
const day = (row:Conversation) => row.time ? localDay(new Date(row.time)) : '';
const kind = (row:Conversation) => row.name.startsWith('【测试】') ? '测试' :
  row.nativeSubagent || row.origin==='assistant' || row.agentId ? '后台' : '普通';

export function DeleteSessions({items, single, remove, close}:{
  items:Conversation[]; single:boolean; remove:ConversationState['deleteSessions']; close:()=>void;
}) {
  const ref = useOpenDialog();
  const [rows] = useState(()=>[...new Map((single ? items : flatten(items)).filter(canDelete).map(row=>[row.threadId!,row])).values()]);
  const [start,setStart] = useState('');
  const [end,setEnd] = useState('');
  const [type,setType] = useState('');
  const [selected,setSelected] = useState<string[]>(single ? rows.map(row=>row.threadId!) : []);
  const [confirm,setConfirm] = useState(single);
  const [busy,setBusy] = useState(false);
  const [turn,setTurn] = useState<string>();
  const [result,setResult] = useState('');
  const visible = rows.filter(row=>(!type || kind(row)===type) && (!start || day(row)>=start) && (!end || (day(row) && day(row)<=end)));
  const targets = visible.filter(row=>selected.includes(row.threadId!));
  const submit = async () => {
    if (!confirm) return setConfirm(true);
    setBusy(true);
    try {
      const results = await remove(targets.map(row=>row.threadId!),turn);
      const failures = results.filter(r=>!r.deleted);
      if (!failures.length) return close();
      setTurn(single ? failures[0].stopTurnId : undefined);
      if (single) return setResult(targets[0].name+'：'+failures[0].error);
      setResult('已删除 '+(results.length-failures.length)+' 条。'+failures.map(r=>
        (targets.find(row=>row.threadId===r.threadId)?.name || r.threadId)+'：'+r.error).join('；'));
    } catch (e) { setTurn(undefined); setResult('请刷新列表核对结果。'+String(e)); }
    finally { setBusy(false); }
  };
  return <dialog ref={ref} className={styles.dialog} aria-label="删除对话" onCancel={e=>{ e.preventDefault(); if(!busy) close(); }}>
    <header><strong>{confirm?'永久删除对话':'选择要删除的对话'}</strong></header>
    {result ? <p role="status">{result}</p> : <>
      {!confirm && <div className={styles.deleteFilter}>
        <label>类型<select value={type} onChange={e=>setType(e.target.value)}><option value="">全部</option>
          {['测试','后台','普通'].map(t=><option key={t}>{t}</option>)}</select></label>
        <label>起始日期<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
        <label>结束日期<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label>
      </div>}
      <p>{confirm?'删除后无法恢复。运行中、有待办或关联成果的对话会保留。':'按当前列表的最后活动日期筛选，最多选择 100 条。'}</p>
      <div className={styles.deleteRows}>
        {(confirm ? targets : visible).map(row=><label key={row.threadId}>
          {!confirm && <input type="checkbox" checked={selected.includes(row.threadId!)} disabled={row.active}
            onChange={e=>setSelected(e.target.checked ? [...selected,row.threadId!] : selected.filter(id=>id!==row.threadId))}/>}
          <span>{row.name}<small>{day(row)} · {row.active?'运行中':kind(row)} · {row.threadId!.slice(-8)}</small></span>
        </label>)}
        {!visible.length && <p>没有符合条件的对话</p>}
      </div>
    </>}
    <footer><button disabled={busy} onClick={close}>{result?'关闭':'取消'}</button>
      {turn && <button className={styles.error} disabled={busy} onClick={()=>void submit()}>{busy?'正在停止并删除…':'停止并永久删除'}</button>}
      {!result && <button className={confirm?styles.error:undefined} disabled={busy || !targets.length || targets.length>100}
        onClick={()=>void submit()}>{busy?'正在删除…':confirm?'永久删除 '+targets.length+' 条':'下一步（'+targets.length+'）'}</button>}</footer>
  </dialog>;
}
