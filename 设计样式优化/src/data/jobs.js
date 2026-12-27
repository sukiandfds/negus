export const projects = ['Negus 设计', '内容运营', '个人资料'];
export const states = ['等我确认', '进行中', '暂停与异常', '已完成'];
export const jobs = [
  {
    id:'layout', title:'选择新版消息列表的布局', owner:'product', project:0, state:0, time:'14:18',
    detail:'两版同宽预览已备好。舒展版每行多留 12 像素，紧凑版在同一屏能多看两条消息。',
    action:'选择布局', options:['舒展版','紧凑版'], result:'产品分析将根据选择继续完善手机对话页。'
  },
  {
    id:'weekly', title:'审阅本周工作简报', owner:'manager', project:1, state:0, time:'13:46',
    detail:'本周完成 8 项移动端检查，图片预览已适配。下周计划调整消息列表，并复查文件上传权限。',
    action:'审阅简报', options:['确认定稿','退回补充数据'], result:'选择只更新这份简报的审核记录，外发需要另行确认。'
  },
  {
    id:'mobile', title:'适配移动端图片预览', owner:'engineer', project:0, state:1, time:'14:26',
    detail:'已适配普通屏和全面屏，正在测试横竖屏切换。', step:'检查横竖屏切换', count:[6,8]
  },
  {
    id:'research', title:'整理同类产品的交互案例', owner:'grok', project:0, state:1, time:'14:11',
    detail:'已整理飞书和 Linear 的导航结构，正在对照其余三个产品。', step:'对照导航与快捷操作', count:[2,5]
  },
  {
    id:'review', title:'复核附件访问权限', owner:'reviewer', project:0, state:1, time:'13:58',
    detail:'已核对登录态、跨项目和链接过期场景，正在复查文件预览。', step:'验证文件预览', count:[3,4]
  },
  {
    id:'audio', title:'整理访谈录音', owner:'negus', project:2, state:2, time:'13:20',
    detail:'分享链接已过期，读取在下载前暂停。请在来源对话里补充有效链接。', step:'原链接已过期'
  },
  {
    id:'kyoto', title:'京都散步指南', owner:'notes', project:2, state:3, time:'14:32',
    detail:'两条步行线路已整理成一份 Markdown 文档。',file:'京都散步指南.md'
  },
  {
    id:'check', title:'移动端交互验收', owner:'test', project:0, state:3, time:'12:10',
    detail:'已完成 8 项检查，覆盖新建会话、搜索、返回、草稿、预览、收藏、归档与文件下载。',file:'移动端验收记录.txt'
  },
  {
    id:'schedule', title:'下周选题排期', owner:'manager', project:1, state:3, time:'10:12',
    detail:'周一：京都路线笔记。周三：消息中心设计。周五：移动办公体验周报。',file:'下周选题排期.txt'
  }
];
