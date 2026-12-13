import { readProjectManagement, readProjectManagementEntry } from "./store.mjs";
import { createProjectPageDraft, readProjectPageDraft, readProjectPageDrafts } from "./page-drafts.mjs";
import { readJson, sendJson } from "../http/request-utils.mjs";
import { requestProject } from "../project-entries/scope.mjs";

export const createManagementRoutes = deps => async (request, response, url) => {
  if (!url.pathname.startsWith("/api/project-management")) return false;
  const { project, projectRoot } = await requestProject(deps, url);
  if (url.pathname === "/api/project-management" && request.method === "GET") {
    sendJson(response, await readProjectManagement({ project, projectRoot }));
    return true;
  }
  if (url.pathname === "/api/project-management/page-drafts" && request.method === "GET") {
    sendJson(response, { drafts: await readProjectPageDrafts({ projectRoot }), source: "runtime/project-page-drafts.json" });
    return true;
  }
  if (url.pathname === "/api/project-management/page-drafts" && request.method === "POST") {
    const body = await readJson(request);
    sendJson(response, await createProjectPageDraft({
      projectRoot,
      request: body.request,
      location: body.location,
    }), 201);
    return true;
  }
  const pageDraftMatch = /^\/api\/project-management\/page-drafts\/([^/]+)$/u.exec(url.pathname);
  if (pageDraftMatch && request.method === "GET") {
    sendJson(response, await readProjectPageDraft({ projectRoot, draftId: decodeURIComponent(pageDraftMatch[1]) }));
    return true;
  }
  const projectManagementEntryMatch = /^\/api\/project-management\/entries\/([A-Z][A-Z0-9]+-\d{3})$/u.exec(url.pathname);
  if (projectManagementEntryMatch && request.method === "GET") {
    sendJson(response, await readProjectManagementEntry({ projectRoot, entryId: projectManagementEntryMatch[1] }));
    return true;
  }
  return false;
};
