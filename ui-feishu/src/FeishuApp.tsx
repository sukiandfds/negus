import { mobileLayout, motionDuration, reduced, usePresence } from '../shared/shared/hooks/useMotion';
import { recordUse } from '../shared/shared/api/recordUse';
import { onFeatureChange } from '../shared/shared/api/projectEvents';
import { refreshModelDefaults } from '../shared/features/models/model/modelDefaults';
import { navigateChat, readRoute } from '../shared/features/conversations/model/chatRoute';
import { lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useThreadResidency } from '../shared/features/conversations/hooks/useThreadResidency';
import { useProjectConversations } from '../shared/features/conversations/hooks/useProjectConversations';
import { useProjectDirectory } from '../shared/features/project-directory/hooks/useProjectDirectory';
import { SecretInputDialog } from '../shared/features/conversations/components/SecretInputDialog';
import { UserInputDialog } from '../shared/features/conversations/components/UserInputDialog';
import { openAgentConversation } from '../shared/features/agent-sharing/navigation/openAgentConversation';
import { LazyPage } from '../shared/components/LazyPage';
import { ShareConversationDialog } from '../shared/features/conversation-sharing/components/ShareConversationDialog';
import { useUsageMonitor } from '../shared/features/usage-monitor/hooks/useUsageMonitor';
import { useDeviceInfo } from '../shared/features/device/hooks/useDeviceInfo';
import { AppRail } from './AppRail';
import { ConversationList } from '../shared/features/project-directory/components/ConversationList';
import { useWarmDaily } from '../shared/features/status-panel/panelCache';
import { ChatWorkspace } from '../shared/features/conversations/components/ChatWorkspace';
import { roomConversation, useConversationRoster } from '../shared/features/project-directory/hooks/useConversationRoster';
import { usePinnedConversations } from '../shared/features/project-directory/hooks/usePinnedConversations';
import { useGroupChats } from '../shared/features/group-chat/hooks/useGroupChats';
import { usePageSnapshot } from '../shared/features/project-directory/hooks/usePageSnapshot';
import { CreateGroupDialog } from '../shared/features/group-chat/components/CreateGroupDialog';
import { GroupWorkspace } from '../shared/features/group-chat/components/GroupWorkspace';
import { pluginSection, PluginPage } from './plugins';
import type { ChatTab, Conversation, ConversationFilter, Section } from '../shared/features/project-directory/model/workspaceTypes';
import { readValidStorage } from '../shared/shared/state/storage';
import { useWorkspacePreference } from '../shared/features/desktop/useWorkspacePreference';
import { AppUpdateNotice } from '../shared/features/app-update/components/AppUpdateNotice';
import { latencyChatActive } from '../shared/features/conversations/realtime/latencyReceipts';


const SettingsPage = lazy(async () => ({ default: (await import('../shared/features/settings/SettingsPage')).SettingsPage }));

const defaultOrigins = ['user', 'assistant', 'employee'];
const originsStorageKey = 'negus:conversation-origins';

function replaceRoute(url: URL) {
  history.replaceState(history.state, '', url.pathname + url.search);
}

export function FeishuApp() {
  const [initialRoute] = useState(readRoute);
  const initialView = initialRoute.view;
  useEffect(
    () =>
      onFeatureChange(feature => {
        if (feature === 'project_pin' || feature === 'employee_open') window.dispatchEvent(new Event('negus:directory-changed'));
        if (feature === 'model_defaults_set' || feature === 'channel_model_set' || feature === 'channel_delete') {
          void refreshModelDefaults().catch(() => {});
        }
        if (
          ['channel_label_set', 'channel_model_set', 'channel_catalog_refresh', 'channel_delete', 'channel_probe'].includes(feature)
        ) {
          window.dispatchEvent(new CustomEvent('negus-channels-updated'));
        }
      }),
    []
  );
  const c = useProjectConversations();
  const directory = useProjectDirectory(c.store);
  useWarmDaily(directory.projects);
  const groups = useGroupChats();
  const [roomId, setRoomId] = useState(initialRoute.roomId);
  const [desktopId, setDesktopId] = useState('');
  const page = usePageSnapshot(c, directory, groups.rooms, roomId, desktopId);
  const viewC = page.conversations;
  const viewDirectory = page.directory;
  const residency = useThreadResidency();
  const usage = useUsageMonitor();
  const device = useDeviceInfo(c.connected);
  const previousList = useRef<Section>('messages');
  const [section, setSection] = useState<Section>(
    initialView === 'employees' ? 'employees' : initialView === 'tasks' ? 'tasks' : pluginSection(initialView) ?? 'messages'
  );
  useEffect(() => { latencyChatActive(section === 'messages'); },[section]);
  const pins = usePinnedConversations();
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [agentId, setAgentId] = useState(initialRoute.agentId);
  const [legacyGroup, setLegacyGroup] = useState(initialView === 'group');
  const singleChat = useRef(viewC);
  if (!roomId) singleChat.current = viewC;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ConversationFilter>(initialView === 'employees' ? 'employees' : initialView === 'tasks' ? 'background' : 'all');
  const [theme, saveTheme, themeError] = useWorkspacePreference(
    'theme', () => [document.documentElement.dataset.theme || 'system'], 'negus.theme');
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme[0];
  }, [theme]);
  const [origins, updateOrigins] = useWorkspacePreference(
    'origins',
    () =>
      readValidStorage<string[]>(
        originsStorageKey,
        (value): value is string[] =>
          Array.isArray(value) && value.every(item => defaultOrigins.includes(item)) && new Set(value).size === value.length
      ) ?? defaultOrigins,
    originsStorageKey
  );
  const [opening, setOpening] = useState('');
  const [openError, setOpenError] = useState('');
  const [details, setDetails] = useState(() => new URLSearchParams(location.search).get("details") === "growth");
  const [destination, setDestination] = useState<{page?: string; project?: string}>({});
  const [settings, setSettings] = useState(initialView === 'settings');
  const [sharing, setSharing] = useState(false);
  const closeSharing = useCallback(() => setSharing(false), []);
  const [tab, setTab] = useState<ChatTab>('messages');
  const [mobileChat, setMobileChat] = useState(initialRoute.hasChat || initialView === 'group');
  const surface = useRef<HTMLDivElement>(null);
  const lastChat = useRef(mobileChat);
  useLayoutEffect(() => {
    const changed = lastChat.current !== mobileChat;
    lastChat.current = mobileChat;
    if (!changed || section.startsWith('plugin:') || reduced() ||
        !mobileLayout.matches) return;
    const page = surface.current?.querySelector(mobileChat ? '.chat-surface:not([hidden])' : '.message-list');
    const animation = page?.animate([{translate:mobileChat ? '100% 0' : '-24% 0'}, {translate:'0 0'}],
      {duration:motionDuration(page, '--duration-page'), easing:getComputedStyle(document.documentElement).getPropertyValue('--ease-spring').trim()});
    return () => animation?.cancel();
  }, [mobileChat, roomId, section]);
  const appearance = { mode: theme[0], save: saveTheme, error: themeError };
  const [railOpen, setRailOpen] = useState(false);
  useEffect(() => {
    if (!railOpen) return;
    const closeOnDesktop = () => { if (!mobileLayout.matches) setRailOpen(false); };
    mobileLayout.addEventListener('change', closeOnDesktop);
    closeOnDesktop();
    return () => mobileLayout.removeEventListener('change', closeOnDesktop);
  }, [railOpen]);
  const groupRoom = roomId ? groups.rooms.find(room => room.id === roomId) : undefined;
  const employee = agentId
    ? directory.projects.find(p => p.employeeId === agentId)
    : viewDirectory.projects.find(p => p.employeeId && viewC.selectedId &&
      (p.mainThreadId === viewC.selectedId || p.conversations?.some(item => item.role !== 'standard' && item.threadId === viewC.selectedId)));
  const autoOpenedAgent = useRef('');
  const pendingIdentity = !page.committed && directory.loading;
  const selectedName = employee?.name || (agentId ? (pendingIdentity ? '' : agentId) : 'Negus 助手');
  const openSettings = (page?: string, project?: string) => {
    setDestination({page, project});
    setSettings(true);
  };
  const closeSettings = () => {
    const url = new URL(location.href);
    if (url.searchParams.get('view') === 'settings' || url.searchParams.has('settingsProject') || url.searchParams.has('item')) {
      url.searchParams.delete('item');
      url.searchParams.delete('settings');
      url.searchParams.delete('settingsProject');
      if (url.searchParams.get('view') === 'settings') {
        url.searchParams.delete('project');
        url.searchParams.set('view', 'conversation');
      }
      replaceRoute(url);
    }
    setSettings(false);
  };
  useEffect(() => {
    const navigate = () => {
      const next = readRoute();
      setRoomId(next.roomId);
      setAgentId(next.agentId);
      setLegacyGroup(next.view === 'group');
      setDestination({});
      setSettings(next.view === 'settings');
      const plugin = pluginSection(next.view);
      if (history.state?.messageList) {
        setSection(previousList.current);
        setRailOpen(false);
        setSharing(false);
      } else if (next.view === 'employees') { setSection('employees'); setFilter('employees'); }
      else if (next.view === 'tasks') { setSection('tasks'); setFilter('background'); }
      else if (plugin) setSection(plugin);
      else if (next.view === 'group' || next.view === 'conversation' || next.agentId) setSection('messages');
      setTab('messages');
      setDetails(false);
      setMobileChat(next.hasChat || next.view === 'group');
    };
    window.addEventListener('negus:navigate', navigate);
    window.addEventListener('popstate', navigate);
    return () => {
      window.removeEventListener('negus:navigate', navigate);
      window.removeEventListener('popstate', navigate);
    };
  }, []);
  useEffect(() => {
    if (!legacyGroup || roomId || !groups.rooms.length) return;
    const fallback = groups.rooms.find(room => !room.archived);
    if (!fallback) return;
    setRoomId(fallback.id);
    const url = new URL(location.href);
    url.searchParams.set('view', 'group');
    url.searchParams.set('roomId', fallback.id);
    replaceRoute(url);
  }, [groups.rooms, legacyGroup, roomId]);
  useEffect(() => {
    if (!agentId || new URLSearchParams(location.search).get('thread') || autoOpenedAgent.current === agentId) return;
    const target = viewDirectory.projects.find(project => project.employeeId === agentId);
    if (!target) return;
    autoOpenedAgent.current = agentId;
    void openAgentConversation({
      agentId,
      threadId: target.mainThreadId || '',
      conversationId: target.mainConversationId || '',
    }).catch(() => {
      autoOpenedAgent.current = '';
    });
  }, [agentId, viewDirectory.projects]);
  const changeSection = useCallback((next: Section) => {
    setSection(next);
    setMobileChat(false);
  }, []);
  useEffect(() => {
    const search = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        changeSection('messages');
        requestAnimationFrame(() => document.getElementById('conversation-search')?.focus());
      }
    };
    window.addEventListener('keydown', search);
    return () => window.removeEventListener('keydown', search);
  }, [changeSection]);
  const showTasks = filter === 'background' || section === 'tasks';
  const { visibleRoster, rosterFor, selected, forwardTargets, hasRoster } = useConversationRoster(
    viewDirectory, page.list.conversations, page.list.rooms, pins.pinned, filter, origins, showTasks
  );
  const open = async (item: Conversation) => {
    if (opening) return false;
    previousList.current = section;
    if (item.roomId) {
      navigateChat({ roomId: item.roomId });
      setOpenError('');
      return true;
    }
    if (!item.agentId && !item.threadId && item.kind) {
      setOpenError(
        item.kind === 'project' ? '此项目尚无总群聊，请展开查看已有对话。' : '此定期任务尚无关联对话，请展开查看执行记录。'
      );
      return false;
    }
    setOpening(item.id);
    setOpenError('');
    try {
      if (item.agentId) {
        const clean = new URL(location.href);
        clean.searchParams.delete('roomId');
        replaceRoute(clean);
        await openAgentConversation({
          agentId: item.agentId,
          threadId: item.pending ? '' : item.threadId,
          conversationId: item.pending ? '' : item.conversationId,
        });
      } else if (item.threadId) {
        navigateChat({ threadId: item.threadId });
      }
      setTab('messages');
      setMobileChat(true);
      setDetails(false);
      return true;
    } catch (reason) {
      setOpenError(reason instanceof Error ? reason.message : '暂时无法进入对话');
      return false;
    } finally {
      setOpening('');
    }
  };
  const archiveRoom = async (id: string, archived: boolean) => {
    await groups.update(id, { archived });
    if (!archived || roomId !== id) return;
    setRoomId('');
    setLegacyGroup(false);
    setMobileChat(false);
    const url = new URL(location.href);
    url.searchParams.delete('roomId');
    if (url.searchParams.get('view') === 'group') url.searchParams.set('view', 'conversation');
    replaceRoute(url);
  };
  const personalProject = directory.projects.find(project => project.kind === 'personal');
  const create = () => {
    const owner = directory.projects.find(p => p.conversations?.some(row => row.threadId === c.selectedId));
    const fromEmployee = Boolean(agentId || owner?.kind === 'employee');
    const target = fromEmployee ? personalProject : owner;
    const root = target?.root || (!fromEmployee && c.session?.cwd) || personalProject?.root || c.project?.root || '';
    navigateChat({});
    setAgentId('');
    autoOpenedAgent.current = '';
    setLegacyGroup(false);
    setDetails(false);
    c.openNewSession(root, '', '', { deferred: true, projectId: target?.projectId });
    setRoomId('');
    setMobileChat(true);
    setSection('messages');
    setTab('messages');
  };
  const back = () => history.state?.mobileChat ? history.back() : setMobileChat(false);
  const createGroupPage = usePresence(creatingGroup);
  const settingsPage = usePresence(settings);
  const share = () => setSharing(true);
  return (
    <div
      data-update-blocked={
        Boolean(
          !page.committed ||
          !c.connected ||
          c.executionStatus.active ||
          settings ||
          creatingGroup ||
          sharing ||
          details ||
          query ||
          section !== 'messages' ||
          tab !== 'messages'
        ) || undefined
      }
      ref={surface}
      className={`feishu-app ${mobileChat ? 'show-chat' : ''} ${railOpen ? 'rail-open' : ''} ${section.startsWith('plugin:') ? 'plugin-open' : ''}`}
    >
      <AppUpdateNotice />
      <AppRail
        section={section}
        connected={c.connected}
        open={railOpen && !mobileChat}
        onClose={() => setRailOpen(false)}
        appearance={appearance}
        onSectionChange={next => {
          changeSection(next);
          setFilter(next === 'employees' ? 'employees' : next === 'tasks' ? 'background' : 'all');
          setOpenError('');
        }}
        onSettings={openSettings}
      />
      <ConversationList
        onWorkspace={() => openSettings("workspace")}
        onProject={openSettings}
        c={viewC}
        residency={residency}
        section={section}
        query={query}
        filter={filter}
        origins={origins}
        onOriginsChange={updateOrigins}
        navigationOpen={railOpen && !mobileChat}
        onToggleNavigation={() => setRailOpen(open => !open)}
        opening={opening}
        openError={pins.error || openError}
        hasRoster={hasRoster}
        initialReady={
          page.list.ready && viewC.initialSyncReady && !viewC.loadingList && !viewC.listError && directory.ready && !directory.error && groups.ready
        }
        visibleRoster={visibleRoster}
        rosterFor={rosterFor}
        onQueryChange={setQuery}
        onFilterChange={next => {
          setFilter(next);
          setSection('messages');
          setOpenError('');
        }}
        onRefresh={() => {
          recordUse('conversation_refresh');
          return Promise.allSettled([viewC.refresh(), groups.refresh()]);
        }}
        onCreate={create}
        onCreateGroup={() => setCreatingGroup(true)}
        pinned={pins.pinned}
        onTogglePin={pins.toggle}
        onRenameRoom={(id, name) => groups.update(id, { name }).then(() => undefined)}
        onArchiveRoom={archiveRoom}
        selectedRoomId={roomId}
        onOpen={item => void open(item)}
      />
      <ChatWorkspace
        inactive={Boolean(roomId)}
        visible={mobileChat || window.innerWidth > 760}
        c={singleChat.current}
        usage={usage}
        initialReady={page.committed}
        tab={tab}
        setTab={setTab}
        details={details}
        setDetails={setDetails}
        agentId={employee?.employeeId || agentId}
        conversationId={selected?.conversationId || employee?.mainConversationId || ''}
        selectedName={selectedName}
        selected={selected}
        targets={forwardTargets}
        onOpenTarget={open}
        onBack={back}
        onShare={share}
      />
      {roomId && (
        <GroupWorkspace
          key={roomId}
          room={groupRoom || { id: roomId, name: '', projectId: '' }}
          projectName={directory.projects.find(project => project.projectId === groupRoom?.projectId)?.name || ''}
          forwardTargets={[
            ...forwardTargets,
            ...groups.rooms
              .filter(item => !item.archived && item.id !== roomId)
              .map(item => roomConversation(item, directory.projects.find(project => project.projectId === item.projectId)?.name)),
          ]}
          onOpenTarget={open}
          onBack={back}
          onShare={share}
          onRename={name => groups.update(roomId, { name })}
        />
      )}
      {section.startsWith('plugin:') && <PluginPage key={section} section={section} onBack={() => setSection('messages')} />}
      {createGroupPage.shown && (
        <CreateGroupDialog
          motion={createGroupPage.exitProps}
          directory={directory}
          onClose={() => setCreatingGroup(false)}
          onCreated={room => {
            setCreatingGroup(false);
            void groups.refresh();
            setSection('messages');
            setFilter('all');
            void open(roomConversation(room));
          }}
        />
      )}
      <ShareConversationDialog
        open={sharing}
        title={roomId ? groupRoom?.name || '群聊' : c.session?.title || selectedName}
        heading={roomId ? '分享当前群聊' : undefined}
        onClose={closeSharing}
      />
      {section === 'messages' && !roomId && viewC.selectedId && <SecretInputDialog key={viewC.selectedId} thread={viewC.selectedId} />}
      {section === 'messages' && !roomId && viewC.userInputRequest?.required &&
        viewC.userInputRequest.threadId === viewC.selectedId && (
          <UserInputDialog key={JSON.stringify([viewC.selectedId,viewC.userInputRequest.turnId,viewC.userInputRequest.requestId])}
            request={viewC.userInputRequest} onSubmit={c.answerUserInput} />
        )}
      {settingsPage.shown && (
        <div {...settingsPage.exitProps} className="settings-overlay">
          <LazyPage name="设置" onBack={closeSettings}>
            <SettingsPage
              key={[destination.page, destination.project].join(':')}
              destination={destination}
              onTasks={() => { closeSettings(); changeSection('tasks'); setFilter('background'); setQuery(''); }}
              appearance={appearance}
              rooms={groups.rooms}
              workspace={{ source: c, directory: viewDirectory, onThread: setDesktopId }}
              projects={directory.projects}
              models={c.models}
              currentModel={c.visibleModel}
              onClose={closeSettings}
              connected={c.connected}
              device={device}
              projectId={personalProject?.projectId || ''}
              projectRoot={c.project?.root || ''}
            />
          </LazyPage>
        </div>
      )}
    </div>
  );
}
