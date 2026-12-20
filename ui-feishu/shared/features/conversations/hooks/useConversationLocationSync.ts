import { useCallback, useEffect, useRef } from "react";
import type { useConversationCatalog } from "./useConversationCatalog";
import type { useConversationSession } from "./useConversationSession";

const conversationLocationKey = () => {
  const params = new URLSearchParams(window.location.search);
  return JSON.stringify([
    params.get("thread") || "",
    params.get("agent") || "",
    params.get("employee") || "",
    params.get("conversation") || "",
    params.get("archived") === "1",
  ]);
};

export function useConversationLocationSync(
  selection: ReturnType<typeof useConversationSession>,
  catalog: ReturnType<typeof useConversationCatalog>,
  enabled: boolean
) {
  const syncLocation = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const requestedArchived = params.get("archived") === "1";
    if (requestedArchived !== catalog.archivedView) {
      await catalog.setArchiveViewMode(requestedArchived, params.has("message"));
      if (!params.has("message")) return;
    }
    const requestedId = params.get("thread") || "";
    const currentId = selection.selectedIdRef.current;
    if (!requestedId) {
      if (currentId) selection.clearSelection();
    } else if (requestedId !== currentId) {
      await selection.adoptSelection(requestedId);
    } else if (!params.has("message")) {
      await selection.loadSession(requestedId);
    }
    await catalog.refreshSessions();
  }, [
    catalog.archivedView,
    catalog.refreshSessions,
    catalog.setArchiveViewMode,
    selection.adoptSelection,
    selection.clearSelection,
    selection.loadSession,
    selection.selectedIdRef,
  ]);

  const syncLocationRef = useRef(syncLocation);
  syncLocationRef.current = syncLocation;
  const locationKeyRef = useRef("");


  useEffect(() => {
    if (!enabled) return;
    locationKeyRef.current = conversationLocationKey();
    const handleNavigation = () => {
      const nextLocationKey = conversationLocationKey();
      if (nextLocationKey === locationKeyRef.current) return;
      locationKeyRef.current = nextLocationKey;
      void syncLocationRef.current();
    };
    window.addEventListener("popstate", handleNavigation);
    window.addEventListener("negus:navigate", handleNavigation);
    return () => {
      window.removeEventListener("popstate", handleNavigation);
      window.removeEventListener("negus:navigate", handleNavigation);
    };
  }, [enabled]);
}
