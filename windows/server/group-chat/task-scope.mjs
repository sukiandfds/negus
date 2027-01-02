import { turnOutcomes as terminalStates } from '../execution/protocol.mjs';

const findTask = (kernel, id) => kernel?.get?.(id) || kernel?.list?.().find(row => row.id === id);

export function taskRoot(kernel, task) {
  let current = task;
  const seen = new Set();
  while (current && (current.parentTaskId || current.resultOf)) {
    const id = current.parentTaskId || current.resultOf;
    if (!id || seen.has(id)) break;
    seen.add(id);
    const parent = findTask(kernel, id);
    if (!parent) break;
    current = parent;
  }
  return current || task;
}

export function taskIsReadOnly(kernel, task) {
  return task?.source?.control?.readOnly === true
    || taskRoot(kernel, task)?.source?.control?.readOnly === true;
}

export function taskInRoom(kernel, task, roomId) {
  return task?.conversationId === roomId
    || task?.source?.roomId === roomId
    || taskRoot(kernel, task)?.source?.roomId === roomId;
}

export function taskMatchesRoomGoal(kernel, room, task, goalId) {
  const root = taskRoot(kernel, task);
  const taskGoalId = task?.source?.goalId || root?.source?.goalId;
  if (taskGoalId || !goalId) return (taskGoalId || "") === (goalId || "");
  const goal = room.sharedState().goals.find(row => row.id === goalId);
  if (!goal) return false;
  const sequence = room.getMessage(task?.source?.messageId || root?.source?.messageId)?.sequence || 0;
  return Boolean(goal.sourceSequence && sequence >= goal.sourceSequence);
}

export function activeGoalTasks(kernel, room, goalId, { writesOnly = false } = {}) {
  const roomId = room.info().id;
  return kernel.list().filter(task => !terminalStates.has(task.state)
    && !task.cancelRequested
    && taskInRoom(kernel, task, roomId)
    && taskMatchesRoomGoal(kernel, room, task, goalId)
    && (!writesOnly || !taskIsReadOnly(kernel, task)));
}
