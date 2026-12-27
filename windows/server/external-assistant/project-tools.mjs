import { deviceHome } from '../conversations/links.mjs';
import { z } from 'zod';
import { actorName, denied } from './access.mjs';
import { readProjectDay } from '../project-status/routes.mjs';
import { projectFiles } from '../project-entries/scope.mjs';
import { readProjectManagement, readProjectManagementEntry } from '../project-management/store.mjs';
import { readProjectProgress } from '../project-progress/store.mjs';
import { createProjectPageDraft, readProjectPageDrafts, readProjectPageDraft } from '../project-management/page-drafts.mjs';

export function registerProjectTools({ deps, register, select, id, rooms }) {
  const entry = row => select(row, ['id','title','type','category','status','statusLabel','summary','priority','updatedAt','updateSummary']);
  const detail = row => ({ ...entry(row), ...select(row, ['userQuote','initialAnalysis','concreteContent','expectedEffect','relatedItems','updates','evidence']) });
  const projectInfo = row => select(row, ['title','phase','goal','status','statusLabel','health','lead','updatedAt']);
  const management = p => readProjectManagement(projectFiles(p));
  const panelHref = (p, settings, item) => deviceHome() + '?' + new URLSearchParams({
    view:'settings', settings, settingsProject:p.projectId, ...(item ? {item} : {}),
  });
  register('project_panel_open','切换项目管理或进度的读取范围，返回同一面板链接', {
    panel:z.enum(['management','progress']),
  }, async (a,p)=>{
    const data = a.panel === 'management' ? await management(p) : await readProjectProgress(projectFiles(p));
    return { projectId:p.projectId, name:p.name, panel:a.panel, entries:data.entries.length,
      href:panelHref(p,a.panel) };
  });
  const calendar = { date: z.iso.date(), offset: z.int().min(-840).max(840).optional() };
  async function activity(a, p) {
    const {day, events} = await readProjectDay(deps.projectActivityIndex, deps.events, {
      projectId:p.projectId, date:a.date, timeZoneOffsetMinutes:a.offset,
    });
    return { date: a.date, offset: day.timeZoneOffsetMinutes, counts: day.counts, events,
      activities: day.activities.map(e => select(e, ['id','kind','occurredAt','title','authorId','authorName','role','text','threadId','roomId','messageId','turnId','commitHash','source','callId','objectId'])),
      warnings: day.warnings.map(w => select(w, ['source','threadId'])) };
  }
  register('project_activity', '按日期与时区偏移分钟数查询项目活动', calendar, activity);
  register('project_status', '查询今日进度、最近会话、待决项。可按日期及偏移分钟数附活动。', {
    ...calendar, date: calendar.date.optional(),
  }, async (a, p) => {
    const data = await management(p);
    const status = deps.projectStatus?.get({ projectId: p.projectId, timeZoneOffsetMinutes: a.offset ?? -new Date().getTimezoneOffset() });
    return { project: projectInfo(data.project), stats: data.stats, inProgress: data.inProgress.map(entry),
      status: select(status, ['dayKey','todayProgress','progressDay','progressUpdatedAt','updateError','conversations']),
      ...(a.date && await activity(a, p)) };
  });
  register('project_memory_get', '查看项目定义、计划、决策、更新、项目经理和项目群入口', {}, async (a, p, projects) => {
    const data = await management(p);
    const manager = projects.find(row => row.employeeId === 'manager');
    return { project: projectInfo(data.project), plan: data.plan.map(entry), updates: data.recentUpdates.slice(0,30),
      decisions: data.entries.filter(row => row.type === 'decision' || row.category === '产品决策').map(entry),
      rooms: rooms(p).map(room => select(room, ['id','name'])),
      managerRef: manager && select(manager, ['projectId','employeeId','mainThreadId']) };
  });
  register('project_entries', '查项目管理分类、计划和需求，可按编号、标题、状态或分类筛选', {
    filter: id.optional(),
  }, async (a, p) => {
    const data = await management(p);
    const rows = data.entries.filter(row => !a.filter || [row.id,row.title,row.category,row.status,row.statusLabel]
      .some(value => value?.toLowerCase().includes(a.filter.toLowerCase())));
    return { entries: rows.map(entry), categories: data.categories.map(c => c.name), plan: data.plan.map(e => e.id) };
  });
  register('project_entry_get', '读需求原话、验收说明、证据及更新历史', {
    entry: z.string().regex(/^[A-Z][A-Z0-9]+-\d{3}$/),
  }, async (a, p) => detail(await readProjectManagementEntry({ ...projectFiles(p), entryId: a.entry })));
  register('project_progress', '查询计划、执行状态和进度日志，指定条目读取详情', { entry: id.optional() }, async (a, p) => {
    const data = await readProjectProgress(projectFiles(p));
    const adapt = row => ({ ...row, priority: row.level });
    if (a.entry) {
      const row = data.entries.find(e => e.id === a.entry);
      if (!row) throw denied();
      return { entry: detail(adapt(row)), href:panelHref(p,'progress',row.id) };
    }
    return { updatedAt: data.updatedAt, entries: data.entries.map(row => entry(adapt(row))),
      plan: data.plan.map(e => e.id), inProgress: data.inProgress.map(e => e.id), updates: data.logs };
  });
  register('project_draft_create', '在项目管理中创建页面草稿', {
    title: z.string().trim().min(1).max(80).optional(), content: z.string().trim().min(4).max(2000),
    location: z.string().trim().max(300).optional(),
  }, async (a, p, _, ctx) => {
    const draft = await createProjectPageDraft({ ...projectFiles(p), title: a.title, request: a.content,
      location: a.location, creatorName: actorName(ctx.actor) });
    return { ...draft, url: '/?view=settings&settings=management&settingsProject=' + encodeURIComponent(p.projectId) + '#' + draft.id };
  }, false, true);
  register('project_drafts', '读取页面草稿目录或详情', { draft: id.optional() }, async (a, p) => a.draft
    ? { draft: await readProjectPageDraft({ ...projectFiles(p), draftId: a.draft }) }
    : { drafts: await readProjectPageDrafts(projectFiles(p)) });
}
