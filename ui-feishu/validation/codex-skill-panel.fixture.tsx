import { createRoot } from 'react-dom/client';
import '../src/style.css';
import type { ExecutionStatus } from '../shared/features/execution/model/types';
import type { ContextStatus } from '../shared/features/context-management/model/types';
import type { CodexModel } from '../shared/features/models/model/types';
import { ConversationComposer } from '../shared/features/conversations/components/ConversationComposer';
import { NativeCodexSettings } from '../shared/features/native-codex/NativeCodexSettings';
import settingsStyles from '../shared/features/settings/SettingsPage.module.css';

const noop = async () => true;
const status = {
  type: 'execution_status', threadId: 'thread', turnId: '', phase: 'idle', label: '', detail: '',
  commentary: '', activities: [], active: false, startedAt: null, updatedAt: null,
} satisfies ExecutionStatus;
const contextStatus = {
  type: 'context_status', threadId: 'thread', model: 'current::test-model', reasoningEffort: '',
  usedTokens: null, contextWindow: null, percentage: null, autoCompactThreshold: null,
  phase: 'idle', message: '', updatedAt: null,
} satisfies ContextStatus;
const models = [{
  id: 'current::test-model', model: 'current::test-model', modelProviderId: 'current',
  providerDisplayName: '当前环境', displayName: '当前环境 · test-model', description: '',
  isDefault: true, available: true, supportedReasoningEfforts: [],
}] satisfies CodexModel[];

function Composer() {
  return <div style={{ width: 'min(720px, 100%)', margin: '0 auto', padding: 16 }}>
    <ConversationComposer connected selected archived={false} status={status} contextStatus={contextStatus}
      shownModel="current::test-model" shownEffort="" models={models} modelsLoading={false}
      modelChanging={false} modelError="" queueing={false} editingMessage={null} onCancelEdit={() => {}}
      onInterrupt={noop} onReview={noop} goal={null} goalBusy={false} goalError=""
      onChangeGoalStatus={noop} onClearGoal={noop} onSetGoal={noop} onEditGoal={noop}
      onCompactContext={noop} onAutoCompactThresholdChange={noop} onModelChange={noop}
      onReasoningEffortChange={noop} onSend={noop} onQueue={noop} />
  </div>;
}

function Settings() {
  return <div className={settingsStyles.page}>
    <aside className={settingsStyles.navigation} aria-hidden="true" />
    <main className={settingsStyles.content}><div className={settingsStyles.contentInner}>
      <NativeCodexSettings />
    </div></main>
  </div>;
}

createRoot(document.getElementById('root')!).render(
  new URLSearchParams(location.search).get('view') === 'settings' ? <Settings /> : <Composer />,
);
