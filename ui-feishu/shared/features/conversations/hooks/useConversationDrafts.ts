import { useCallback, useEffect, useRef, useState } from "react";
import { createClientId } from "../../../shared/id/clientId";
import { readLocalCache, writeLocalCache } from "../../../shared/state/localCache";
import { readModelCatalog } from "../../models/data/modelCatalogCache";
import { providerIdOf, readModelDefaults, resolveVisibleModel } from "../../models/model/modelDefaults";
import { conversationApi } from "../data/conversationApi";
import { isPendingThread } from "../model/pendingThread";
import type { useConversationCatalog } from "./useConversationCatalog";
import type { useConversationSession } from "./useConversationSession";
import type { useConversationModel } from "./useConversationModel";
import type { useContextManagement } from "../../context-management/hooks/useContextManagement";
import type { SessionSummary } from "../model/types";

export function useConversationDrafts(
  selection: ReturnType<typeof useConversationSession>,
  catalog: ReturnType<typeof useConversationCatalog>,
  contextManagement: ReturnType<typeof useContextManagement>,
  { draftSettingsRef, modelChoiceRef }: ReturnType<typeof useConversationModel>,
  cancelEditMessage: () => void
) {
  const desktopPreparingRef = useRef<Promise<boolean> | null>(null);
  const [renaming, setRenaming] = useState(false);
  const draftNames = useRef(new Map<string, string>());
  const pendingCreatesRef = useRef(new Map<string, Promise<string>>());
  const deferredCreatesRef = useRef(new Map<string, () => Promise<string>>());
  const openingNewSessionRef = useRef(false);
  const waitForThread = useCallback(
    async (threadId: string, waitForContext = false) => {
      if (!isPendingThread(threadId)) return threadId;
      const deferred = deferredCreatesRef.current.get(threadId);
      if (deferred && !pendingCreatesRef.current.has(threadId)) {
        const task = deferred();
        pendingCreatesRef.current.set(threadId, task);
        void task
          .then(id => {
            if (id) deferredCreatesRef.current.delete(threadId);
            else pendingCreatesRef.current.delete(threadId);
          })
          .catch(() => {
            pendingCreatesRef.current.delete(threadId);
          });
      }
      const realId = await (pendingCreatesRef.current.get(threadId) || Promise.resolve(""));
      if (realId && waitForContext) {
        const started = Date.now();
        while (Date.now() - started < 8000 && selection.selectedIdRef.current === realId) {
          if (modelChoiceRef.current.threadId === realId && modelChoiceRef.current.contextSettled) return realId;
          await new Promise(resolve => window.setTimeout(resolve, 40));
        }
        return "";
      }
      return realId || "";
    },
    [selection.selectedIdRef, modelChoiceRef]
  );

  const renameSession = useCallback(
    async (name: string) => {
      const threadId = selection.selectedIdRef.current;
      const normalized = name.trim();
      if (!threadId || !normalized || normalized.length > 120 || renaming) return false;
      if (isPendingThread(threadId)) {
        draftNames.current.set(threadId, normalized);
        selection.updateCurrentSession(threadId, current => ({ ...current, title: normalized }));
        return true;
      }
      setRenaming(true);
      try {
        const renamed = await conversationApi.rename(threadId, normalized);
        selection.updateCurrentSession(threadId, current => ({
          ...current,
          ...renamed,
          title: renamed.title || normalized,
        }));
        catalog.updateSessionSummary(renamed);
        window.dispatchEvent(new CustomEvent("negus:session-renamed", { detail: renamed }));
        return true;
      } catch {
        return false;
      } finally {
        setRenaming(false);
      }
    },
    [catalog.updateSessionSummary, renaming, selection.selectedIdRef, selection.updateCurrentSession]
  );

  useEffect(() => {
    const renamed = (event: Event) => {
      const summary = (event as CustomEvent<SessionSummary>).detail;
      if (!summary?.threadId) return;
      selection.updateCurrentSession(summary.threadId, current => ({ ...current, ...summary }));
      catalog.updateSessionSummary(summary);
    };
    window.addEventListener("negus:session-renamed", renamed);
    return () => window.removeEventListener("negus:session-renamed", renamed);
  }, [selection.updateCurrentSession, catalog.updateSessionSummary]);

  const openNewSession = useCallback(
    (
      projectRoot = "",
      requestedModel = "",
      requestedProviderId = "",
      options: { projectId?: string; deferred?: boolean; onCreated?: (threadId: string) => void } = {}
    ) => {
      if (openingNewSessionRef.current) return false;
      openingNewSessionRef.current = true;
      const defaults = readModelDefaults();
      const models = readModelCatalog();
      const model = requestedModel || resolveVisibleModel(models, defaults, "", "");
      const entry = models.find(item => item.model === model);
      const providerId = requestedProviderId || (entry ? providerIdOf(entry) : defaults.providerId);
      const pendingId = `pending:${createClientId("new")}`;
      selection.setCreatedSession({
        threadId: pendingId,
        source: "codex",
        title: "新对话",
        updatedAt: new Date().toISOString(),
        messageCount: 0,
        latestUser: "",
        latestAssistant: "",
        archived: false,
        readOnly: false,
        cwd: projectRoot,
        model,
        messages: [],
      });
      const create = async () => {
        const draft = draftSettingsRef.current.get(pendingId);
        const chosenModel = draft?.model || model;
        const chosenEntry = readModelCatalog().find(entry => entry.model === chosenModel);
        const chosenProvider = draft && chosenEntry ? providerIdOf(chosenEntry) : providerId;
        const reasoningEffort = draft?.reasoningEffort ?? defaults.effort;
        const created = await catalog.createSession(projectRoot, chosenModel, pendingId, chosenProvider, true, reasoningEffort, options.projectId);
        if (!created) return "";
        const choice = draftSettingsRef.current.get(pendingId);
        if (choice && selection.selectedIdRef.current === created) draftSettingsRef.current.set(created, choice);
        draftSettingsRef.current.delete(pendingId);
        contextManagement.applyModelSettings(created, {
          model: chosenModel,
          reasoningEffort,
        });
        if (draftNames.current.has(pendingId)) {
          const renamed = await conversationApi.rename(created, draftNames.current.get(pendingId)!).catch(() => {
            if (selection.selectedIdRef.current === created) selection.setSessionError("对话已创建，但标题保存失败，请重新命名");
            return null;
          });
          if (renamed) {
            selection.updateCurrentSession(created, current => ({ ...current, ...renamed }));
            catalog.updateSessionSummary(renamed);
            draftNames.current.delete(pendingId);
          }
        }
        options.onCreated?.(created);
        return created;
      };
      if (options.deferred) {
        deferredCreatesRef.current.set(pendingId, create);
        openingNewSessionRef.current = false;
        return true;
      }
      const task = create();
      pendingCreatesRef.current.set(pendingId, task);
      void task.finally(() => {
        openingNewSessionRef.current = false;
      });
      return true;
    },
    [catalog.createSession, selection.setCreatedSession]
  );

  const prepareDesktopConversation = useCallback(
    (projectRoot: string) => {
      if (desktopPreparingRef.current) return desktopPreparingRef.current;
      const task = (async () => {
        if (!projectRoot) return false;
        const key = `negus:desktop-thread:v1:${projectRoot}`;
        const saved = readLocalCache(key, (value): value is string => typeof value === "string");
        if (saved) {
          // A partial/stale list must not create a replacement conversation.
          selection.selectSession(saved, false);
          const loaded = await selection.loadSession(saved);
          if (!loaded && selection.store.readErrorStatus.get(saved) !== 404) return false;
          const existing = loaded ? selection.store.committed.get(saved)?.session : null;
          if (loaded && !existing) return false;
          if (existing && existing.cwd?.replace(/\\/g, "/") !== projectRoot.replace(/\\/g, "/")) return false;
          if (existing && !existing.archived && !existing.readOnly) {
            selection.selectSession(existing.threadId);
            return true;
          }
        }
        cancelEditMessage();
        return openNewSession(projectRoot, "", "", {
          deferred: true,
          onCreated: id => writeLocalCache(key, id),
        });
      })().catch(() => false);
      desktopPreparingRef.current = task;
      void task.finally(() => {
        desktopPreparingRef.current = null;
      });
      return task;
    },
    [openNewSession, selection.selectSession, selection.loadSession, selection.store, cancelEditMessage]
  );

  return { waitForThread, openNewSession, prepareDesktopConversation, renameSession, renaming };
}
