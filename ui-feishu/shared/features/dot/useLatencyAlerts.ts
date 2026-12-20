import { useEffect, useState } from "react";
import { fetchJson } from "../../shared/api/http";
import { onFeatureChange } from "../../shared/api/projectEvents";

type AlertSummary = { alerts: { id:string; state:string }[]; truncated:boolean };

export function useLatencyAlerts() {
  const [summary,setSummary] = useState<AlertSummary>({ alerts:[],truncated:false });
  useEffect(() => {
    const controller = new AbortController();
    let timer = 0, loading = false, changed = false;
    const read = async () => {
      if (controller.signal.aborted || document.visibilityState === "hidden") return;
      if (loading) { changed = true; return; }
      loading = true;
      try {
        const result = await fetchJson<AlertSummary>("/api/ops/latency?alerts=1&open=1&summary=1",controller.signal);
        if (!controller.signal.aborted && Array.isArray(result.alerts)) setSummary(result);
      } catch { /* Keep the last observed summary until a later read succeeds. */ }
      finally { loading = false; if (changed) { changed = false; schedule(); } }
    };
    const schedule = () => {
      if (!timer && !controller.signal.aborted) timer = window.setTimeout(() => { timer = 0; void read(); }, 250);
    };
    const onFeature = onFeatureChange(feature => { if (feature === "assistant_latency_list") schedule(); });
    window.addEventListener("negus:server-reconnected",schedule);
    document.addEventListener("visibilitychange",schedule);
    const poll = window.setInterval(schedule,30_000);
    void read();
    return () => {
      controller.abort(); onFeature(); window.clearTimeout(timer); window.clearInterval(poll);
      window.removeEventListener("negus:server-reconnected",schedule);
      document.removeEventListener("visibilitychange",schedule);
    };
  },[]);
  return summary;
}
