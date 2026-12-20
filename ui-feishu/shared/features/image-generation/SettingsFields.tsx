import type { ReactNode } from 'react';
import { ModelSelect } from '../models/components/ModelSelect';
import { SecretField } from '../../components/SecretField';
import type { ProviderDraft } from './settingsTypes';
import styles from '../settings/SettingsPage.module.css';

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className={styles.section}><h2>{title}</h2><div className={styles.panel}>{children}</div></section>;
}
export function SettingRow({ label, children }: { label: string; children: ReactNode }) {
  return <div className={styles.row}><span className={styles.rowLabel}>{label}</span><div className={styles.control}>{children}</div></div>;
}
export function ProviderFields({ draft, onChange, models, disabled, onDiscover }: {
  draft: ProviderDraft; onChange: (draft: ProviderDraft) => void; models: string[];
  disabled: boolean; onDiscover: () => void;
}) {

  const input = (field: 'name' | 'website' | 'baseUrl' | 'userId', label: string, placeholder = '可不填') =>
    <SettingRow label={label}><input aria-label={label} value={draft[field]} maxLength={2000} autoComplete="off" placeholder={placeholder}
      onChange={event => onChange({ ...draft, [field]: event.target.value })} /></SettingRow>;
  return <fieldset className={styles.fields} disabled={disabled}>
    <SettingsSection title="供应商">
      {input('name', '配置名称')}
      {input('website', '供应商官网', 'https://example.com')}
      {input('baseUrl', 'API 接口地址', 'https://api.example.com/v1')}
    </SettingsSection>
    <SettingsSection title="账户信息">
      {input('userId', '用户 ID')}
      <SettingRow label="用户 Key"><SecretField label="用户 Key" value={draft.userKey} mode={draft.userKeyMode} disabled={disabled}
        onChange={(userKey, userKeyMode) => onChange({ ...draft, userKey, userKeyMode })} /></SettingRow>
    </SettingsSection>
    <SettingsSection title="模型调用">
      <SettingRow label="分组 Key"><SecretField label="分组 Key" value={draft.groupKey} mode={draft.groupKeyMode} disabled={disabled}
        onChange={(groupKey, groupKeyMode) => onChange({ ...draft, groupKey, groupKeyMode })} /></SettingRow>
      <SettingRow label="分组模型"><div className={styles.modelInput}>
        <ModelSelect label="分组模型" currentModel={draft.model}
          models={models.map(model => ({ id: model, model, displayName: model }))}
          disabled={disabled} loading={false} changing={false} error=""
          onChange={model => onChange({ ...draft, model })} />
        <button type="button" disabled={disabled} onClick={onDiscover}>刷新模型</button>
      </div></SettingRow>
      <SettingRow label="手填模型"><input aria-label="手填模型" value={draft.model} maxLength={200}
        placeholder="也可直接输入模型名" onChange={event => onChange({ ...draft, model: event.target.value })} /></SettingRow>
      <SettingRow label="默认质量"><select aria-label="默认质量" value={draft.quality}
        onChange={event => onChange({ ...draft, quality: event.target.value })}>
        <option value="">自动（保持当前规则）</option>
        <option value="auto">auto</option><option value="low">low</option><option value="medium">medium</option>
        <option value="high">high</option><option value="xhigh">xhigh</option><option value="max">max</option>
      </select></SettingRow>
    </SettingsSection>
  </fieldset>;
}
