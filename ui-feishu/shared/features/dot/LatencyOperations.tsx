import { useEffect, useState, type FormEvent } from "react";
import { fetchJson } from "../../shared/api/http";

type Alert = { id:string; kind:string; state:"open"|"recovered" };
type RecordRow = {
  id:string; employee:string; thread:string; conversation:string; turn:string; at:number; origin:string;
  pageState:string; spans:Record<string,number|null>; alerts:Alert[];
  tools:{ id:string; durationMs:number|null; nextStepGapMs:number|null }[];
  mcp:{ id:string; admissionMs:number|null; actionMs:number|null; auditAndReplyMs:number|null }[];
  unknown:string[]; truncated?:boolean; pageConditions:{ visibility:string; connection:string };
  events:{ stage:string; at:number; status?:string; id?:string }[];
};
type Report = { alerts?:Array<Alert & { employee:string; thread:string; record:string }>; records:RecordRow[]; candidates:{ id:string; name:string }[]; dropped:number|null; truncated?:boolean; pending?:boolean };

const alertNames: Record<string,string> = {
  first_visible_timeout:"10 秒内未收到正文呈现回执", stage_stalled:"阶段等待较久", question:"助手等待补充信息",
  execution_exception:"执行异常", delivery_missing:"结果待回传", reply_not_pushed:"已结束，未见正文推送",
};
const pageStates: Record<string,string> = {
  rendered:"正文已呈现", history_read_error:"本地历史读取失败", automatic_response:"自动响应", background:"标签页在后台", client_left:"已离开会话", disconnected:"连接已断开",
  awaiting_receipt:"等待页面回执", no_sending_browser:"没有发送端浏览器",
};
const spanNames: Record<string,string> = {
  browserPreparationMs:"页面提交准备", serverBeforeQueueMs:"收件至入队", queueMs:"排队",
  queueReceiptMs:"入队至排队回执", dispatchPreparationMs:"调度准备", dispatchToRuntimeStartMs:"调度至运行启动",
  runtimeStartToInternalTextMs:"运行启动至首段文本", internalTextToPushMs:"首段文本至正文推送",
  clientReceiveToApplyMs:"浏览器接收至应用", clientApplyToRenderMs:"应用至正文呈现", sendToVisibleMs:"发送至正文呈现",
};

const msLabel = (value:number|null) => value == null ? "无记录" : `${value} 毫秒`;

export function LatencyOperations({ initiallyOpen = false }: { initiallyOpen?:boolean }) {
  const [opened,setOpened] = useState(initiallyOpen);
  const [employee,setEmployee] = useState("");
  const [thread,setThread] = useState("");
  const [from,setFrom] = useState("");
  const [to,setTo] = useState("");
  const [query,setQuery] = useState("alerts=1");
  const [report,setReport] = useState<Report>();
  const [error,setError] = useState(false);
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    let reading = false;
    const read = async () => {
      if (reading || document.visibilityState === "hidden") return;
      reading = true;
      try {
        const result = await fetchJson<Report>("/api/ops/latency?" + query,controller.signal);
        setReport(result);
        setError(false);
      } catch { if (!controller.signal.aborted) setError(true); }
      finally { reading = false; }
    };
    void read();
    const timer = window.setInterval(read,2000);
    document.addEventListener("visibilitychange",read);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange",read); };
  },[opened,query]);
  const search = (event?:FormEvent, selected = employee) => {
    event?.preventDefault();
    const params = new URLSearchParams();
    if (selected.trim()) params.set("employee",selected.trim());
    if (thread.trim()) params.set("thread",thread.trim());
    if (from) params.set("from",new Date(from).toISOString());
    if (to) params.set("to",new Date(to).toISOString());
    if (!selected.trim() && !thread.trim()) params.set("alerts","1");
    setQuery(params.toString());
  };
  return <details className="dot-card dot-latency" open={opened} onToggle={event => setOpened(event.currentTarget.open)}>
    <summary>回复运行记录与提醒</summary>
    {opened && <>
      <form onSubmit={search}>
        <label>员工 <input value={employee} onChange={e => setEmployee(e.target.value)} placeholder="姓名或员工编号" /></label>
        <label>会话编号 <input value={thread} onChange={e => setThread(e.target.value)} /></label>
        <label>开始 <input type="datetime-local" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label>结束 <input type="datetime-local" value={to} onChange={e => setTo(e.target.value)} /></label>
        <button type="submit">查询记录</button>
      </form>
      {error && <p role="status">读取失败，请检查时间范围是否在七天内，再查询。</p>}
      {report && report.candidates.length > 1 && <p>请选择员工： {report.candidates.map(e =>
        <button key={e.id} onClick={() => { setEmployee(e.id); search(undefined,e.id); }}>{e.name}（{e.id}）</button>)}</p>}
      {report && !report.records.length && report.candidates.length <= 1 && <p>这个时间范围内没有符合条件的记录。</p>}
      {Boolean(report?.alerts?.length) && <ul aria-label="运营提醒">{report?.alerts?.map(alert =>
        <li key={alert.id}>{alert.employee || alert.thread} · {alertNames[alert.kind] || alert.kind} · {alert.state === "recovered" ? "已恢复" : "待核查"}</li>)}</ul>}
      {report?.records.map(row => <details className="dot-latency-record" key={row.id}>
        <summary>{row.employee || row.thread} · {new Date(row.at).toLocaleString()} · {pageStates[row.pageState]}</summary>
        <p>{pageStates[row.pageConditions.visibility] || (row.pageConditions.visibility==="foreground" ? "前台会话" : "页面状态无记录")}
          {" · "}{row.pageConditions.connection==="connected" ? "已连接" : row.pageConditions.connection==="disconnected" ? "连接已断开" : "连接状态无记录"}</p>
        <p>会话 {row.thread} {row.turn && <>· 轮次 {row.turn}</>}</p>
        <dl>{Object.entries(row.spans).map(([name,ms]) => <div key={name}>
          <dt>{spanNames[name] || name}</dt><dd>{ms == null ? "无记录" : `${ms} 毫秒`}</dd>
        </div>)}</dl>
        {row.tools.length > 0 && <table><caption>工具执行与下一步间隔</caption><thead><tr><th scope="col">事件</th>
          <th scope="col">耗时</th><th scope="col">到下步</th></tr></thead><tbody>{row.tools.map(tool =>
            <tr key={tool.id}><td>{tool.id}</td><td>{msLabel(tool.durationMs)}</td><td>{msLabel(tool.nextStepGapMs)}</td></tr>)}</tbody></table>}
        {row.mcp.length > 0 && <table><caption>MCP 操作分段</caption><thead><tr><th scope="col">事件</th>
          <th scope="col">准入</th><th scope="col">执行</th><th scope="col">记录和回执</th></tr></thead>
          <tbody>{row.mcp.map(call => <tr key={call.id}><td>{call.id}</td><td>{msLabel(call.admissionMs)}</td>
            <td>{msLabel(call.actionMs)}</td><td>{msLabel(call.auditAndReplyMs)}</td></tr>)}</tbody></table>}
        {row.events.filter(event=>event.stage==="history_error").map(event =>
          <p key={event.at}>内部记录：{({EACCES:"读取权限不足",EPERM:"读取权限不足",ENOENT:"本地文件已移除",EIO:"磁盘读取异常",invalid_history:"历史文件缺少有效元数据"} as Record<string,string>)[event.status || ""] || "本地历史读取失败"}</p>)}
        {row.truncated && <p>仅展示部分过程事件。保留最近终态和恢复回执。</p>}
        {row.unknown.includes("reply_attempt") && <p>这次正文缺少对应的原提交回执。</p>}
        {row.unknown.includes("steer_acceptance") && <p>原生接收待按原提交编号核对。</p>}
        {row.events.some(event=>event.stage==="automatic_input_response") && <p>本轮包含系统自动应答。</p>}
        <p>正文呈现回执只表示页面呈现，不代表已读。</p>
      </details>)}
      {Boolean(report?.dropped) && <p>日志缓冲丢失 {report?.dropped} 条。</p>}
      {report?.pending && <p>日志正在写入，页面会继续刷新。</p>}
      {report?.truncated && <p>还有更多记录，可缩小时间范围。</p>}
    </>}
  </details>;
}
