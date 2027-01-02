import { useEffect, useSyncExternalStore } from "react";
import { modelCatalogFor, readModelCatalog } from "../data/modelCatalogCache";
import { refreshModelCatalog } from "../data/modelCatalogRefresh";
import { currentConversationId } from "../../../shared/api/conversationScope";

export function useModels() {
  const conversationId = currentConversationId();
  const catalog = modelCatalogFor(conversationId);
  const cached = useSyncExternalStore(catalog.subscribe, catalog.getSnapshot);
  const models = cached.data ?? readModelCatalog();
  const loading = cached.refreshing;
  useEffect(() => {
    // Warm only this conversation's local directory; never query a supplier on open.
    void refreshModelCatalog("", conversationId, false).catch(() => {});
    const refresh = () => {
      void refreshModelCatalog("", conversationId).catch(() => {});
    };
    window.addEventListener('negus-channels-updated', refresh);
    return () => window.removeEventListener('negus-channels-updated', refresh);
  }, [conversationId]);

  return { models, loading, loaded: cached.data !== null, error: cached.error };
}
