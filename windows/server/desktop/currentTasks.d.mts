import type { DirectoryProject, DirectoryConversation, ProjectRuntimeStatus } from "../../../ui-feishu/shared/features/project-directory/model/types";
import type { ThreadGoal } from "../../../ui-feishu/shared/features/goals/model/types";

export interface CurrentTask {
  id: string;
  project: DirectoryProject;
  conversation: DirectoryConversation;
  title: string;
  label: string;
  category: "running" | "completed" | "other";
  attention: boolean;
  updatedAt: string;
  goal?: ThreadGoal | null;
}
export function collectCurrentTasks(projects: DirectoryProject[], statuses: Record<string, ProjectRuntimeStatus>, goals: Record<string, ThreadGoal | null>): CurrentTask[];
export function taskPreview(tasks: CurrentTask[]): { running: CurrentTask[]; completed: CurrentTask[]; items: CurrentTask[] };
