import { fetchJson } from "../../../shared/api/http";
import type { ProjectEntry, EntryUpdate } from "../../project-entries/types";

interface ProgressEntry extends Omit<ProjectEntry, "typeLabel" | "priority" | "updates"> {
  level: string | null;
  updates: EntryUpdate[];
}

interface ProgressResponse {
  project: string;
  updatedAt: string;
  entries: ProgressEntry[];
  plan: ProgressEntry[];
  inProgress: ProgressEntry[];
  categories: { name: string; entries: ProgressEntry[] }[];
  logs: EntryUpdate[];
}

const toEntry = (entry: ProgressEntry): ProjectEntry => ({
  ...entry,
  priority: entry.level,
  typeLabel: entry.type,
});

export async function fetchProjectProgress(projectId: string, signal?: AbortSignal) {
  const data = await fetchJson<ProgressResponse>("/api/project-progress?projectId=" + encodeURIComponent(projectId), signal);
  return {
    ...data,
    entries: data.entries.map(toEntry),
    plan: data.plan.map(toEntry),
    inProgress: data.inProgress.map(toEntry),
    categories: data.categories.map(category => ({ ...category, entries: category.entries.map(toEntry) })),
    logs: data.logs.map(log => ({ ...log, userImpact: log.title })),
  };
}

export type ProjectProgressDocument = Awaited<ReturnType<typeof fetchProjectProgress>>;
