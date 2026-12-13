export interface EntryUpdate {
  at: string | null;
  status: string;
  statusLabel: string;
  change: string;
  userImpact?: string;
  evidence?: string;
  entryId?: string;
  title?: string;
  category?: string;
  priority?: string | null;
}

export interface ProjectEntry {
  id: string;
  type: string;
  typeLabel: string;
  category: string;
  title: string;
  summary: string;
  priority: string | null;
  status: string;
  statusLabel: string;
  updatedAt: string | null;
  updateSummary: string;
  userQuote?: string;
  initialAnalysis?: string;
  concreteContent?: string;
  expectedEffect?: string;
  relatedItems?: string[];
  sourcePath?: string;
  updatesPath?: string;
  updates?: EntryUpdate[];
  evidence?: string[];
}
