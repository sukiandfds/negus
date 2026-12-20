import { sendJson } from "./request-utils.mjs";
import { createModelChannelRoutes } from "../models/model-channels.mjs";

const createObserverReader = (observerPort) => async (threadId = "") => {
  try {
    const query = threadId ? `?threadId=${encodeURIComponent(threadId)}` : "";
    const response = await fetch(`http://127.0.0.1:${observerPort}/status${query}`);
    if (!response.ok) throw new Error(`observer HTTP ${response.status}`);
    return await response.json();
  } catch {
    return { connected: false, summaryStatus: "offline", summary: "" };
  }
};

export const createSystemRoutes = options => {
  const { token, project, projectRoot, device, observerPort, realtime } = options;
  const readObserverStatus = createObserverReader(observerPort);
  const channels = options.channelRoutes || createModelChannelRoutes(options);
  return async (request, response, url) => {
    if (url.pathname === "/api/project") {
      sendJson(response, { name: project, root: projectRoot, mode: "interactive" });
      return true;
    }
    if (url.pathname === "/api/device") {
      sendJson(response, device);
      return true;
    }
    if (url.pathname === "/api/share-link" && request.method === "GET") {
      sendJson(response, { token });
      return true;
    }
    if (url.pathname === "/api/status") {
      sendJson(response, await readObserverStatus(url.searchParams.get("threadId") || ""));
      return true;
    }
    if (url.pathname === "/events") {
      realtime.connect(request, response);
      return true;
    }
    return channels(request, response, url);
  };
};
