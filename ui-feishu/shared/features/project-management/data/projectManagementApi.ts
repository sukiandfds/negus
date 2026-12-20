import { fetchJson, postJson } from "../../../shared/api/http";
import type { ProjectManagementDocument, ProjectManagementEntryDetail, ProjectPageDraft } from "../model/types";

const endpoint = (projectId: string, route = "") =>
  `/api/project-management${route}?projectId=${encodeURIComponent(projectId)}`;

export const fetchProjectManagement = (projectId: string, signal: AbortSignal) =>
  fetchJson<ProjectManagementDocument>(endpoint(projectId), signal);

export const fetchProjectManagementEntry = (projectId: string, entryId: string, signal: AbortSignal) =>
  fetchJson<ProjectManagementEntryDetail>(endpoint(projectId, "/entries/" + encodeURIComponent(entryId)), signal);

export const createProjectPageDraft = (projectId: string, input: { request: string; location: string }) =>
  postJson<ProjectPageDraft>(endpoint(projectId, "/page-drafts"), input);
