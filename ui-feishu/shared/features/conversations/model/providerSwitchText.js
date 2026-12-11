export const modelSwitchNotice = (model, state) => {
  if (!model) return '';
  if (state === 'failed') return '模型切换失败';
  const value = String(model);
  if (/^(?:正在切换至|已切换至|模型切换失败)/u.test(value)) return value;
  const label = value.split('::').at(-1) || value;
  return state === 'switching' ? `正在切换至 ${label}…` : `已切换至 ${label}`;
};
