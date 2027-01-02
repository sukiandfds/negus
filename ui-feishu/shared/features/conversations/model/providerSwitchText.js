export const modelSwitchNotice = (model, state) => {
  if (!model) return '';
  if (state === 'failed' || model === '模型切换失败') return '模型切换失败';
  const label = String(model).replace(/^(?:正在切换至|已切换至|已选择)\s*/u, '').replace(/…$/u, '').split('::').at(-1);
  if (state === 'switching') return `正在切换至 ${label}…`;
  return state === 'confirmed' ? `已切换至 ${label}` : `已选择 ${label}`;
};
