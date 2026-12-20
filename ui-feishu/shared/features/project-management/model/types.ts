import type { ProjectEntry, EntryUpdate } from "../../project-entries/types";
export type { ProjectEntry as ProjectManagementEntry, EntryUpdate as ProjectManagementUpdate } from "../../project-entries/types";

export interface ProjectManagementEntryDetail extends ProjectEntry {
  userQuote: string;
  initialAnalysis: string;
  concreteContent: string;
  expectedEffect: string;
  relatedItems: string[];
  sourcePath: string;
  updatesPath: string;
  updates: EntryUpdate[];
  evidence: string[];
}

export interface ProjectPageDraftComponent {
  id: string;
  type: string;
  label: string;
  description: string;
}

export interface ProjectPageDraft {
  id: string;
  creatorName?: string;
  type: "page_draft";
  title: string;
  request: string;
  location: string;
  status: "draft";
  statusLabel: string;
  createdAt: string;
  updatedAt: string;
  components: ProjectPageDraftComponent[];
  dataBinding: { status: string; statusLabel: string; message: string };
  publication: { status: string; statusLabel: string; canPublish: boolean };
  source: string;
}

export interface ProjectManagementCategory {
  name: string;
  entries: ProjectEntry[];
}

export interface ProjectManagementProject {
  id: string;
  title: string;
  status: string;
  statusLabel: string;
  health: string;
  goal: string;
  phase: string;
  lead: string;
  updatedAt: string | null;
  source: string;
}

export interface ProjectManagementDocument {
  project: ProjectManagementProject;
  plan: ProjectEntry[];
  inProgress: ProjectEntry[];
  categories: ProjectManagementCategory[];
  entries: ProjectEntry[];
  recentUpdates: EntryUpdate[];
  pageDrafts?: ProjectPageDraft[];
  stats: {
    total: number;
    inProgress: number;
    blocked: number;
    completed: number;
  };
  updatedAt: string;
  source: string;
}
