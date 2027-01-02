import { Monitor, Moon, Sun } from 'lucide-react';

export type Appearance = { mode: string; save: (value: string[]) => void; error: boolean };

const choices = [
  { mode: 'system', label: '跟随系统', Icon: Monitor },
  { mode: 'light', label: '浅色', Icon: Sun },
  { mode: 'dark', label: '深色', Icon: Moon },
];

export function ThemeChoices({ appearance, className, icons }: {
  appearance: Appearance; className: string; icons?: boolean;
}) {
  return <>
    <div className={className} role="group" aria-label="主题">
      {choices.map(({ mode, label, Icon }) =>
        <button key={mode} type="button" data-mode={mode} title={label} aria-label={label}
          aria-pressed={appearance.mode === mode} onClick={() => appearance.save([mode])}>
          {icons && <Icon size={17} aria-hidden="true" />}<span>{label}</span>
        </button>)}
    </div>
    {appearance.error && <p role="alert">主题同步失败，请刷新后重新选择。</p>}
  </>;
}
