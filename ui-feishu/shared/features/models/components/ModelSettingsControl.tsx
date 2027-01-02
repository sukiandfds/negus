import { usePresence } from '../../../shared/hooks/useMotion';
import { useDismissibleLayer } from "../../../shared/hooks/useDismissibleLayer";
import {IntelligenceEfficiencyControl} from '../../intelligence-efficiency/components/IntelligenceEfficiencyControl';
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Pencil, RefreshCw } from "lucide-react";
import { ChannelManager } from "./ChannelManager";
import { useChannelCatalog } from "../hooks/useChannelCatalog";
import type { CodexModel } from "../model/types";
import { channelProviderId, providerIdForModel } from "../model/modelDefaults";
import { formatModelDisplayName } from "../model/modelDisplayName";
import { formatReasoningEffort } from "../model/reasoningEffortLabels";
import { ConfigurationSelect, ModelSelect } from "./ModelSelect";
import { ReasoningEffortSelect } from "./ReasoningEffortSelect";
import { ModelCatalogFeedback } from "./ModelCatalogFeedback";
import { updateCatalog, useCatalogRefresh, refreshModelCatalog, type CatalogResult } from "../data/modelCatalogRefresh";
import styles from "./ModelSelect.module.css";

interface ModelSettingsControlProps {
  usageControl?: ReactNode;
  currentModel: string;
  currentEffort: string;
  models: CodexModel[];
  disabled: boolean;
  loading: boolean;
  changing: boolean;
  error: string;
  onModelChange: (model: string, reasoningEffort?: string) => Promise<boolean>;
  onReasoningEffortChange: (reasoningEffort: string) => Promise<boolean>;
}

export function ModelSettingsControl({
  usageControl, currentModel, currentEffort, models, disabled, loading, changing, error,
  onModelChange, onReasoningEffortChange,
}: ModelSettingsControlProps) {
  const [open, setOpen] = useState(false);
  const menuMotion = usePresence(open);
  const [channelsOpen, setChannelsOpen] = useState(false);
  const view = useRef(0);
  const [emptyResults, setEmptyResults] = useState<CatalogResult[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = models.find(entry => entry.model === currentModel);
  const buttonLabel = [currentModel ? formatModelDisplayName(currentModel, current?.displayName?.split(" · ").at(-1)) : "选择模型",
    formatReasoningEffort(currentEffort)].filter(Boolean).join(" · ");
  const { channelOptions, channelsLoading, channelError, load } = useChannelCatalog(models, currentModel, open && "menu");
  useEffect(() => {
    if (open && !models.length && !loading && !error) void refreshModelCatalog("", undefined, false).catch(() => {});
  }, [open]);
  const providerOf = (model: string) => providerIdForModel(models, model);
  const provider = providerOf(currentModel);
  const selectedProvider = provider;
  const visibleModels = models.filter(model => providerOf(model.model) === selectedProvider);
  const busy = changing;
  const { pending: refreshing, error: refreshError } = useCatalogRefresh(provider);
  useEffect(() => {
    view.current++;
    setEmptyResults([]);
    return () => { view.current++; };
  }, [provider, open, channelsOpen]);
  const closeMenu = () => { if (!busy) setOpen(false); };
  const stageModel = async (model: string) => {
    if (!model) return false;
    return onModelChange(model, currentEffort);
  };
  const stageChannel = async (providerId: string) => {
    const entry = channelOptions.find(item => channelProviderId(item) === providerId);
    const option = entry?.availableModel || entry?.modelKey || models.find(model => providerOf(model.model) === providerId)?.model;
    return option ? stageModel(option) : false;
  };
  const refresh = () => {
    if (channelError) void load(true, true).catch(() => {});
    if (!models.length && error) return refreshModelCatalog("", undefined, false).catch(() => {});
    const token = view.current;
    return updateCatalog(provider, rows => {
      if (token === view.current) setEmptyResults(rows);
    });
  };

  useDismissibleLayer({
    active: open && !channelsOpen && !emptyResults.length,
    onDismiss: closeMenu,
    allowEscape: () => !rootRef.current?.querySelector('[role="dialog"] [role="dialog"]'),
    isInside: target => target instanceof Node && Boolean(rootRef.current?.contains(target)),
  });

  return (
    <div className={styles.settings} ref={rootRef}>
      <button
        className={styles.trigger}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        title={buttonLabel}
        onClick={() => setOpen(value => !value)}
      >
        <span>{buttonLabel}</span>
        <ChevronDown aria-hidden="true" />
      </button>
      {menuMotion.shown ? (
        <div {...menuMotion.exitProps} className={styles.settingsMenu} role="dialog" aria-label="模型设置">
          <div className={styles.settingRow}>
            <div className={styles.modelPicker}>模型<IntelligenceEfficiencyControl/></div>
            <div className={styles.modelPicker}>
            <ModelSelect
              currentModel={currentModel}
              models={visibleModels}
              loading={loading && !models.length}
              changing={busy}
              error={refreshError || error}
              disabled={disabled}
              onChange={stageModel}
            />
            <button className={styles.refreshButton} type="button"
              title={loading || refreshing ? "正在刷新模型" : "刷新配置模型"}
              aria-label="刷新配置模型" aria-busy={loading || refreshing}
              disabled={loading || refreshing || busy}
              onClick={() => void refresh()}>
              <RefreshCw size={14} aria-hidden="true" />
            </button>
            </div>
          </div>
          <label className={styles.settingRow}>
            <span>推理强度</span>
            <ReasoningEffortSelect
              currentModel={current}
              currentEffort={currentEffort}
              loading={loading && !models.length}
              changing={busy}
              error={refreshError || error}
              disabled={disabled}
              onChange={onReasoningEffortChange}
            />
          </label>
          {disabled ? <small className={styles.menuHint}>当前会话不支持修改</small> : null}
          <div className={styles.menuHint} role="status">{!models.length
            ? loading || refreshing ? "正在加载模型…" : error ? "点击刷新重试。" : "暂无可用模型，请刷新。"
            : !visibleModels.length ? "当前配置没有可选模型，请切换配置或刷新。"
            : refreshing ? "正在刷新，仍可选择已有模型。" : "下一轮发送时生效，不影响正在运行的任务。"}</div>
          {refreshError || error || channelError ? <small className={styles.menuError} role="alert">{refreshError || error || channelError}</small> : null}
          <div className={styles.settingRow}>
            <div className={styles.modelPicker}>配置{usageControl}</div>
            <div className={styles.modelPicker}>
              <ConfigurationSelect value={selectedProvider} disabled={disabled || busy}
                empty={channelsLoading || (loading && !models.length) ? "加载中…" : channelError ? "加载失败，请刷新" : "选择配置"}
                options={channelOptions.map(entry => ({ id: channelProviderId(entry), name: entry.name }))}
                onChange={id => void stageChannel(id)} />
              <button className={styles.refreshButton} type="button" title="编辑配置" aria-label="编辑配置" disabled={busy} onClick={() => setChannelsOpen(true)}>
                <Pencil size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {emptyResults.length ? <ModelCatalogFeedback results={emptyResults} onClose={() => setEmptyResults([])}
        onDeleted={() => { window.dispatchEvent(new Event("negus-channels-updated")); }} /> : null}
      {channelsOpen ? <ChannelManager currentModel={currentModel} models={models} onClose={() => setChannelsOpen(false)} /> : null}
    </div>
  );
}
