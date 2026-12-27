export const guide = {
  title: '京都散步指南',
  prompt: '把这几份京都旅行资料整理成一份两日散步指南，想避开人潮，慢慢逛。',
  intro: '我把行程分成了东山和岚山两条步行路线，每天只安排一个片区，下午留给小店和咖啡馆。',
  routes: [
    ['东山的清晨', '南禅寺 → 哲学之道 → 法然院', '早上 7:30 从蹴上站出发，穿过南禅寺水路阁，沿疏水渠向北走。法然院的茅草山门适合慢慢看，午后在一乘寺找一家书店。'],
    ['岚山的午后', '常寂光寺 → 祇王寺 → 嵯峨鸟居本', '上午从嵯峨岚山站直接往常寂光寺走，避开渡月桥一带。午后沿旧街走到鸟居本，回程留意末班公交。']
  ],
  tip: '两天都可以随时折返。出发前再核对寺院开放时间，雨天石阶湿滑，建议穿防滑鞋。'
};
export const contacts = [
  ['notes', '资料总结', 'fox', '员工', '京都散步指南已整理好，含两条路线', '14:32', '我', 0, true],
  ['product', '产品分析', 'owl', '员工', '新版对话页的交互细节已更新', '14:18', '我', 2, true],
  ['team', 'Negus 设计组', 'group', '群聊', '技术研发：预览已就绪，大家看看', '13:54', '员工', 3],
  ['engineer', '技术研发', 'cat', '员工', '正在检查横竖屏切换', '13:20', '派工'],
  ['project', '工作空间改版', 'folder', '项目', '消息列表的视觉方案已更新', '11:46', 'Codex'],
  ['manager', '运营管理', 'bear', '员工', '本周的工作简报已经汇总好了', '10:12', '我'],
  ['test', '移动端验收', 'check', '后台', '已完成 8 项交互检查', '昨天', '派工'],
  ['reviewer', '风控质量', 'rabbit', '员工', '正在验证附件预览权限', '昨天', '派工'],
  ['negus', 'Negus 助手', 'logo', '员工', '访谈录音的分享链接已过期', '周四', '我'],
  ['grok', 'Grok 助手', 'bird', '员工', '正在整理产品的交互案例', '周三', '我'],
  ['past', '秋季阅读清单', 'folder', '项目', '整理了 12 本书的阅读笔记', '11/20', '我']
].map(([id,name,face,kind,preview,time,source,unread=0,pinned=false]) =>
  ({id,name,face,kind,preview,time,source,unread,pinned,archived:id==='past',resident:['engineer','notes','product'].includes(id)}));

export const models = ['GPT-6.3 Astra','GPT-6.2 Sol','DeepSeek Flash'];
export const themes = ['浅色','深色','跟随系统'];
