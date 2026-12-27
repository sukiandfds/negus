export type GoalFields = { title: string; constraints: string };
export function goalFields(goal: {
  title: string; actor?: { id: string }; constraints?: string; output?: string; criteria?: string;
  steps?: {text: string}[]; summary?: string;
}): GoalFields;
