import { readJson, sendJson } from "../http/request-utils.mjs";

export const createMediaRoutes = (media) => async (request, response, url) => {
  if (media.htmlDelivery?.serve(request, response, url)) return true;
  if (url.pathname === "/api/uploads/plan" && request.method === "POST") {
    const enabled = media.cos && request.headers.origin === media.cos.origin;
    sendJson(response, enabled ? media.cos.plan(await readJson(request, 4096)) : { direct: true });
    return true;
  }
  if (url.pathname === "/api/uploads" && request.method === "POST") {
    const controller = new AbortController();
    const disconnect = () => { if (!response.writableEnded) controller.abort(); };
    response.once?.('close',disconnect);
    try {
      const upload = await media.upload(request, {
        name: url.searchParams.get("name") || "attachment",
        mimeType: request.headers["content-type"] || "",
        signal:controller.signal,
      });
      if (!response.destroyed) sendJson(response, upload, 201);
    } finally { response.off?.('close',disconnect); }
    return true;
  }
  if (url.pathname === "/api/media/previews" && request.method === "POST") {
    const enabled = media.cos && request.headers.origin === media.cos.origin;
    const ids = enabled ? (await readJson(request, 4096))?.ids : [];
    sendJson(response, Array.isArray(ids) ? media.previewLinks(ids.slice(0, 64)) : {});
    return true;
  }
  if (url.pathname.startsWith("/api/media/")) {
    const id = url.pathname.slice("/api/media/".length);
    const local = id.startsWith("cos.") && media.cos ? await media.cos.resolve(id, media) : null;
    await media.serve(request, response, local?.id || id, {
      download: url.searchParams.get("download") === "1",
      preview: url.searchParams.get("preview") === "display" ? "display" : url.searchParams.get("preview") === "1",
      save: url.searchParams.get("save") === "1",
    });
    return true;
  }
  return false;
};
