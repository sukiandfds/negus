import { flushConversationSnapshot } from "../../conversations/data/conversationSnapshot";
import { useCallback, useEffect, useRef, useState } from "react";
import { registerServiceWorker, type ServiceWorkerUpdateHandle } from "../../../pwa/registerServiceWorker";
import { fetchWebVersion, type WebVersion } from "../data/versionApi";
import { onFeatureChange } from "../../../shared/api/projectEvents";
import { recordUse } from "../../../shared/api/recordUse";

const IDLE_MS = 3000;
function safeToReload() {
  return document.visibilityState === "visible" && navigator.onLine &&
    !document.querySelector('[data-update-blocked="true"], [role="dialog"], dialog[open]') &&
    !Array.from(document.querySelectorAll("[data-reading-history]")).some(node => node.getClientRects().length > 0);
}
const CLIENT_BUILD_ID = __APP_BUILD_ID__;

export function useAppUpdate() {
  const serviceWorker = useRef<ServiceWorkerUpdateHandle | null>(null);
  const [availableVersion, setAvailableVersion] = useState<WebVersion | null>(null);
  const [serviceWorkerUpdate, setServiceWorkerUpdate] = useState(false);
  const [applying, setApplying] = useState(false);

  const busy = useRef(false);
  const lastActivity = useRef(0);

  useEffect(() => {
    if (import.meta.env.DEV) return;

    let disposed = false;
    let checking = false;
    let preparedBuildId = "";
    const controller = new AbortController();
    const worker = registerServiceWorker({
      buildId: CLIENT_BUILD_ID,
      onUpdateAvailable: () => {
        if (!disposed) setServiceWorkerUpdate(true);
      },
    });
    serviceWorker.current = worker;

    const check = async () => {
      if (checking || disposed) return;
      checking = true;
      try {
        const version = await fetchWebVersion(controller.signal);
        if (version.buildId && version.buildId !== CLIENT_BUILD_ID && !disposed) {
          setAvailableVersion(version);
          if (preparedBuildId !== version.buildId) {
            preparedBuildId = version.buildId;
            void worker.prepareUpdate(version.buildId);
          }
        }
      } catch {
        // A temporary network or server restart should not replace the active task UI with an error.
      } finally {
        checking = false;
      }
    };
    const checkWhenVisible = () => {
      if (document.visibilityState === "visible") void check();
    };

    void check();
    window.addEventListener("negus:server-reconnected", checkWhenVisible);
    const unsubscribe = onFeatureChange(feature => { if (feature === 'web_update') void check(); });
    window.addEventListener("focus", checkWhenVisible);
    window.addEventListener("online", checkWhenVisible);
    document.addEventListener("visibilitychange", checkWhenVisible);

    return () => {
      disposed = true;
      unsubscribe();
      controller.abort();
      window.removeEventListener("negus:server-reconnected", checkWhenVisible);
      window.removeEventListener("focus", checkWhenVisible);
      window.removeEventListener("online", checkWhenVisible);
      document.removeEventListener("visibilitychange", checkWhenVisible);
      worker.dispose();
      serviceWorker.current = null;
    };
  }, []);

  const apply = useCallback(async (automatic: boolean) => {
    const idle = () => safeToReload() && Date.now() - lastActivity.current >= IDLE_MS;
    if (busy.current || (automatic && !idle())) return;
    busy.current = true;
    setApplying(true);
    try {
      await serviceWorker.current?.activateUpdate(availableVersion?.buildId);
      await flushConversationSnapshot();
      if (!automatic || idle()) window.location.reload();
    } finally {
      busy.current = false;
      setApplying(false);
    }
  }, [availableVersion?.buildId]);

  useEffect(() => {
    if (!availableVersion) return;
    const activity = () => { lastActivity.current = Date.now(); };
    activity();
    const events = ["input", "keydown", "pointerdown", "scroll", "visibilitychange"];
    events.forEach(event => document.addEventListener(event, activity, true));
    // Only inspect local idle state while a confirmed new build is pending.
    const timer = window.setInterval(() => { void apply(true); }, 1000);
    return () => {
      window.clearInterval(timer);
      events.forEach(event => document.removeEventListener(event, activity, true));
    };
  }, [availableVersion, apply]);

  return {
    updateAvailable: Boolean(availableVersion) || serviceWorkerUpdate,
    applying,
    applyUpdate: () => { recordUse("web_update"); return apply(false); },
  };
}
