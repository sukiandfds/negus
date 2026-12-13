import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { invoke } from './invoke.mjs';
import { denied } from './access.mjs';
import { canSend } from './messages.mjs';
import { editTile, tileMessage } from '../desktop/layout.mjs';
import { collectCurrentTasks, taskPreview } from '../desktop/currentTasks.mjs';

export function registerDesktopTools({ deps, register, id, select, workError }) {
  const endpoint = '/api/desktop/workspace';
  const preference = z.enum(['origins','hiddenModels','expanded']);
  const revision = z.int().nonnegative();
  const scope = (p, key) => {
    if (key === 'expanded') return p.projectId;
    if (p.kind !== 'personal') throw denied();
    return '';
  };
  const get = (p,key) => invoke(deps.workspaceRoutes, endpoint, { query:{ key,scope:scope(p,key) } });
  const save = async (p,ctx,key,value,revision) => {
    await ctx.checkGrant();
    return invoke(deps.workspaceRoutes, endpoint, { externalActor:ctx.actor, body:{ key,scope:scope(p,key),value,revision } });
  };
  register('workspace_preference_get','查看会话来源筛选、能力榜隐藏模型（个人主项目）或项目进度展开项。', {
    key:preference,
  }, (a,p) => get(p,a.key));
  register('workspace_preference_set','按版本设置会话来源 origins（user、assistant、employee）、隐藏模型 hiddenModels 或展开项 expanded。', {
    key:preference, value:z.array(z.string().min(1).max(512)).max(2048), revision,
  }, (a,p,_,ctx) => save(p,ctx,a.key,a.value,a.revision),false,true);

  // Desktop layout is global. Keep old conversations, request context and media URLs private.
  const layout = ({ value, revision }) => ({
    revision, tiles:value.map(tile => ({
      ...select(tile,['id','kind','title','x','y','w','h','shape','pinned','clock']),
      ...(tile.image && { image:select(tile.image,['alt','shape']) }),
      ...(tile.content && { hasContent:true }),
    })),
  });
  register('workspace_layout_get','查看个人主项目的工作台组件与布局版本，宽 12 列。',{},async(_,p) => layout(await get(p,'tiles')));
  const shape = z.enum(['circle','rectangle']);
  const tile = z.strictObject({
    kind:z.enum(['tasks','content','automations']),title:z.string().trim().min(1).max(120),
    x:z.int().min(0).max(10),y:z.int().min(0).max(500),w:z.int().min(2).max(12),h:z.int().min(2).max(24),
    pinned:z.boolean(),shape,display:z.enum(['clock','logo','image','blank']),file:id,
  }).partial();
  register('workspace_tile_set','编辑个人工作台。无 id 新建区域，可移动、缩放、固定、移除或设置北京时间、图标和项目图片。', {
    id:id.optional(), revision, changes:tile.optional(), remove:z.boolean().default(false),
  }, async (a,p,_,ctx) => {
    const {value,revision} = await get(p,'tiles');
    if (a.revision !== revision) throw workError('工作台已更新，请重读布局版本');
    if (a.id && !value.some(t => t.id === a.id)) throw denied();
    if (a.remove && (!a.id || a.changes)) throw workError('移除时请只指定组件编号和版本');
    if (!a.remove && !Object.keys(a.changes || {}).length) throw workError('请指定要添加或修改的组件属性');
    const { display, file, ...changes } = a.changes || {};
    if (Boolean(file) !== (display === 'image')) throw workError('显示图片时请提供当前项目的图片编号');
    let image;
    if (file) {
      const {entry} = deps.locate(p,file);
      if (!entry.mimeType.startsWith('image/')) throw denied();
      await deps.readFile(p,file);
      image = {src:'/api/media/'+entry.id,alt:entry.name};
    }
    const next = editTile(value,{id:a.id || randomUUID(),remove:a.remove,changes,display,image});
    if (next === value) throw workError('请检查组件类型、固定位置和空白区域，最多 60 个组件');
    return layout(await save(p,ctx,'tiles',next,revision));
  },false,true);

  register('workspace_tile_message','在个人主项目授权会话中针对工作台区域提需求，使用同一组件名称、位置与编号。', {
    id, revision, thread:id, text:z.string().trim().min(1).max(31000),
  },async (a,p,_,ctx)=>{
    const {value,revision} = await get(p,'tiles');
    if (a.revision !== revision) throw workError('工作台已更新，请重读布局版本');
    const tile = value.find(t => t.id === a.id);
    if (!tile || !canSend(p.conversations.find(c=>c.threadId===a.thread),p.projectId)) throw denied();
    return deps.museMessages.submit({project:p.projectId,thread:a.thread,text:tileMessage(tile,a.text),
      submissionId:ctx.requestId},ctx,deps);
  },false,true);

  register('workspace_current_tasks','按工作台规则查看当前项目的执行、目标和最近三项预览。',{},async(_,p) => {
    const statuses = {}, goals = {}, unavailable = [];
    const queue = p.conversations.filter(c => c.threadId && !c.archived && !c.pendingOpen
      && (!c.targetProjectId || c.targetProjectId === p.projectId));
    const conversations = [...queue];
    await Promise.all(Array.from({length:Math.min(3,queue.length)},async() => {
      while (queue.length) {
        const {threadId,conversationId} = queue.shift();
        statuses[threadId] = deps.execution?.getStatus(threadId);
        try {
          const value = await invoke(deps.conversationRoutes,'/api/session/goal',{query:{threadId,conversationId}});
          goals[threadId] = value.goal;
        } catch { unavailable.push(threadId); }
      }
    }));
    const tasks = collectCurrentTasks([{...p,conversations}],statuses,goals);
    return { tasks:tasks.map(t=>select(t,['id','title','label','category','attention','updatedAt'])),
      preview:taskPreview(tasks).items.map(t=>t.id),unavailable };
  });
}
