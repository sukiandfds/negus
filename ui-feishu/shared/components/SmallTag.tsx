import './morandi.css';

export type Tone = 'blue' | 'sage' | 'violet' | 'ochre' | 'rose' | 'slate';

export function detailTone(label = '', surface: 'tag' | 'icon' = 'tag'): Tone {
  if (/已记录/.test(label)) return surface === 'icon' ? 'rose' : 'sage';
  if (/分类.*讨论/.test(label)) return surface === 'icon' ? 'violet' : 'blue';
  if (/开发|实现/.test(label)) return surface === 'icon' ? 'ochre' : 'slate';
  if (/提交|推送|上线|发布|产物|结果/.test(label)) return 'sage';
  if (/验证|测试|审查|审核|待办/.test(label)) return 'rose';
  if (/需求|关联|排查|分析/.test(label)) return 'ochre';
  if (/代码/.test(label)) return 'slate';
  if (/分类|执行步骤/.test(label)) return 'violet';
  return 'blue';
}

export function SmallTag({children, tone = detailTone(children), className = 'sp-tag'}:
  {children: string; tone?: Tone; className?: string}) {
  return <span className={className} data-morandi={tone}>{children}</span>;
}
