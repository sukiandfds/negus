import { useState, type MouseEvent } from 'react';
import { ArrowRight, ArrowUpRight, Bell, CalendarDays, Check, CircleAlert, Clock3, History, RefreshCw, Sparkles, Star } from 'lucide-react';
import { type DotBriefing, type DotItem, type useDot } from './useDot';
import { LatencyOperations } from './LatencyOperations';
import { OngoingDot } from './OngoingDot';
import './dot.css';

type Props = {
  dot: ReturnType<typeof useDot>; showLatency?:boolean; opening: boolean; openError: string;
  onAssistant: (target: NonNullable<DotBriefing['assistant']>) => void;
  onOrigin: (href: string) => void;
};

const formatTime = (time?: string) => time
  ? new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(time))
  : '';

const icons = { needsAttention: CircleAlert, active: Clock3, planned: CalendarDays, results: Check, history: History };

function DotCard({ item, dot, onOrigin }: { item: DotItem; dot: Props['dot']; onOrigin: Props['onOrigin'] }) {
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOrigin(event.currentTarget.href);
  };
  return <li className={`dot-card ${item.unread ? 'dot-card-unread' : ''}`}>
    <div className="dot-card-kicker"><span>{item.label}</span>{item.unread && <span className="dot-new">有更新</span>}</div>
    <h3>{item.title}</h3>
    <div className="dot-card-meta">
      <span>{item.owner}</span>
      {item.owner !== item.projectName && <span>{item.projectName}</span>}
      {item.nextAt ? <time dateTime={item.nextAt}>下次 {formatTime(item.nextAt)}</time>
        : item.updatedAt && <time dateTime={item.updatedAt}>更新 {formatTime(item.updatedAt)}</time>}
    </div>
    {item.summary && <p className="dot-summary">{item.summary}</p>}
    {item.resultSummary && item.resultSummary !== item.summary && <p className="dot-summary">已有结果：{item.resultSummary}</p>}
    {item.deliveryError && <details className="dot-summary">
      <summary>查看回传失败原因</summary>{item.deliveryError}
    </details>}
    <div className="dot-card-actions">
      {item.href && <a href={item.href} onClick={open}>{item.destination}<ArrowUpRight size={14} aria-hidden /></a>}
      {item.taskHref && <a href={item.taskHref} onClick={open}>打开任务对话<ArrowUpRight size={14} aria-hidden /></a>}
      {item.revision && <button type="button" aria-pressed={item.followed} disabled={Boolean(dot.pending || dot.loading)}
        onClick={() => void dot.act(item, item.followed ? 'unfollow' : 'follow')}>
        <Star size={15} fill={item.followed ? 'currentColor' : 'none'} aria-hidden />{item.followed ? '取消关注' : '关注'}
      </button>}
      {item.unread && <button type="button" disabled={Boolean(dot.pending || dot.loading)} onClick={() => void dot.act(item, 'read')}>
        <Check size={15} aria-hidden />标记已阅
      </button>}
    </div>
  </li>;
}

export function DotPage({ dot, showLatency, opening, openError, onAssistant, onOrigin }: Props) {
  const [followedOnly, setFollowedOnly] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const { briefing, updates } = dot;
  const focus = briefing?.focusId && !dot.error
    ? briefing.sections.flatMap(section => section.items).find(row => row.id === briefing.focusId)
    : undefined;
  const focusLink = focus?.taskHref || focus?.href;
  const groups = briefing?.sections.map(group => ({
    ...group, items: group.items.filter(item => !followedOnly || item.followed)
      .sort((a, b) => Number(b.unread) - Number(a.unread) || Number(b.followed) - Number(a.followed)),
  })).filter(group => group.items.length);
  return <main className="dot-page" aria-labelledby="dot-heading">
    <div className="dot-content">
      <header className="dot-hero">
        <div className="dot-eyebrow"><span className="dot-symbol"><Sparkles size={17} aria-hidden /></span> NEGUS · 个人助理</div>
        <h1 id="dot-heading">Dot</h1>
        {focus && focusLink ? <button type="button" className="dot-focus" disabled={opening} onClick={() => onOrigin(focusLink)}>
          <span>{focus.label}</span><strong>{focus.title}</strong><ArrowUpRight size={16} aria-hidden />
        </button> : <p>把事情交给助理，关注任务后在这里收取进展提醒。</p>}
        <button className="dot-primary" type="button" disabled={!briefing?.assistant || opening}
          onClick={() => briefing?.assistant && onAssistant(briefing.assistant)}>
          和助理说说 <ArrowRight size={16} aria-hidden />
        </button>
        {briefing && !briefing.assistant && <p className="dot-hint">工作伙伴中没有可用的 Negus 助理。</p>}
      </header>
      <OngoingDot ready={Boolean(briefing?.assistant?.threadId)} onOrigin={onOrigin} />
      <div className="dot-briefing-bar">
        <div><h2>工作简报</h2>{briefing && <span>最近刷新 {formatTime(briefing.checkedAt)}</span>}</div>
        <div className="dot-controls">
          <button type="button" aria-pressed={followedOnly} onClick={() => setFollowedOnly(value => !value)}>
            <Bell size={16} aria-hidden />{followedOnly ? '只看关注中' : '只看关注'}
            {updates.unreadCount > 0 && <span className="dot-count">{updates.unreadCount}</span>}
          </button>
          <button type="button" aria-label="刷新简报" title="刷新简报" disabled={dot.loading} onClick={dot.refresh}><RefreshCw size={16} aria-hidden /></button>
        </div>
      </div>
      <LatencyOperations initiallyOpen={showLatency} />
      {openError && <p className="dot-error" role="alert">{openError}</p>}
      {dot.actionError && <p className="dot-error" role="alert">{dot.actionError}。可刷新简报后重试。</p>}
      {dot.error && <p className="dot-error" role="alert">简报读取失败：{dot.error}。{briefing && '当前显示上次读取的内容。'}请点“刷新简报”重试。</p>}
      {!briefing && !dot.error && <p className="dot-hint" role="status">正在读取简报…</p>}
      {groups && !groups.length && <p className="dot-empty">{followedOnly ? '还没有关注的事项。' : '有任务进展时会显示在这里。'}</p>}
      {groups && <div className="dot-sections">
        {groups.map(group => {
          const Icon = icons[group.id as keyof typeof icons] || CircleAlert;
          const { items } = group;
          const preview = group.id === 'history' && !followedOnly ? items.filter(item => item.unread) : items.slice(0, 6);
          const shown = expanded[group.id] ? items : preview;
          return <section className={`dot-section dot-${group.id}`} key={group.id} aria-label={group.label}>
            <h2><Icon size={18} aria-hidden />{group.label}<span>{items.length}</span></h2>
            {shown.length > 0 && <ul>{shown.map(item => <DotCard key={item.id} item={item} dot={dot} onOrigin={onOrigin} />)}</ul>}
            {items.length > preview.length && <button className="dot-more" type="button" aria-expanded={!!expanded[group.id]}
              onClick={() => setExpanded(old => ({ ...old, [group.id]: !old[group.id] }))}>
              {expanded[group.id] ? '收起' : `查看全部 ${items.length} 项`}
            </button>}
          </section>;
        })}
      </div>}
      {!followedOnly && briefing?.scheduleIssue && <p className="dot-hint">{briefing.scheduleIssue}</p>}
    </div>
  </main>;
}
