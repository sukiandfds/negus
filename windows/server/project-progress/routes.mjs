import { requestProject } from "../project-entries/scope.mjs";
import { readProjectProgress } from "./store.mjs";
import { sendJson } from "../http/request-utils.mjs";

export const createProgressRoutes = deps => async (request, response, url) => {
  if (url.pathname !== "/api/project-progress" || request.method !== "GET") return false;
  sendJson(response, await readProjectProgress(await requestProject(deps, url)));
  return true;
};
