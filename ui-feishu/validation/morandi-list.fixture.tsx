import {createRoot} from 'react-dom/client';
import {ConversationRows} from '../src/components/ConversationRows';
import type {Conversation,ConversationState} from '../src/types';
import '../shared/styles/tokens.css';
import '../shared/styles/global.css';
import '../src/style.css';

const items:Conversation[]=[
  {id:'pm',name:'产品分析',agentId:'researcher',main:true,preview:'已整理今天的开发和修复任务。'},
  {id:'room',name:'设计评审群',kind:'group',preview:'技术研发：窄屏效果已经核对。'},
  {id:'user',name:'首页布局调整',origin:'user',preview:'保留原来的布局和文字间距。'},
  {id:'dev',name:'技术研发',agentId:'developer',main:true,preview:'默认模型已更新，原会话继续使用。'},
  {id:'agent',name:'图片上传复验',agentId:'developer',origin:'assistant',preview:'重新选图后已恢复默认设置。'},
  {id:'clock',name:'每日工作摘要',kind:'automation',preview:'已汇总今天的进度。'},
  {id:'sync',name:'同步记录核对',origin:'codex',preview:'正在核对列表里的最后一条消息。'},
].map(row=>({...row,subtitle:'',threadId:row.id})) as Conversation[];
createRoot(document.querySelector('main')!).render(<ConversationRows items={items} c={{archiveBusyIds:new Set()} as ConversationState} opening="" query="" onOpen={item=>document.body.dataset.open=item.id} />);
